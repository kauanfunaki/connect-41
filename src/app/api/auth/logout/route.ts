import { NextRequest, NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { verifyRefresh } from "@/lib/auth/jwt";
import { idDoSucessor } from "@/lib/auth/renovacao";
import crypto from "crypto";
import { logAudit } from "@/lib/audit";
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookieOptions, refreshCookieOptions } from "@/lib/auth/cookies";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const raw = req.cookies.get("refresh_token")?.value;

  if (raw) {
    try {
      const payload = verifyRefresh(raw);
      const tokenHash = crypto.createHash("sha256").update(raw).digest("hex");
      const prisma = getPrisma();
      const stored = await prisma.refreshToken.findUnique({ where: { id: payload.jti } });
      if (stored && stored.tokenHash === tokenHash) {
        // O sucessor junto (13/11/2026): saindo com um token que acabou de ser
        // renovado por outro pedido, o sucessor ficaria vivo e a tolerância da
        // renovação (src/lib/auth/renovacao.ts) ainda o aceitaria.
        await prisma.refreshToken.updateMany({
          where: { id: { in: [payload.jti, idDoSucessor(payload.jti)] }, userId: stored.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        // A saída na Auditoria (05/12/2026, FUN-1111), no escritório da conta.
        const dono = await prisma.user.findUnique({ where: { id: stored.userId }, select: { tenantId: true } });
        if (dono) await logAudit({ tenantId: dono.tenantId, userId: stored.userId, action: "auth.logout", ok: true });
      }
    } catch {
      // token inválido/expirado — apenas limpa o cookie
    }
  }

  const res = NextResponse.json({ ok: true });
  // maxAge 0 com AS MESMAS opções da gravação — inclusive `domain`. Atributo
  // diferente não apaga o cookie, cria outro.
  res.cookies.set(ACCESS_COOKIE, "", accessCookieOptions(0));
  res.cookies.set(REFRESH_COOKIE, "", refreshCookieOptions(0));
  return res;
}
