// O PDF do relatório mensal (17/12/2026, FUN-1432): o mesmo que vai por e-mail.

import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { ehMes } from "@/lib/controladoria/datas";
import { pdfDoRelatorio } from "@/lib/controladoria/relatorio";
import { relatorioDoMes } from "@/lib/controladoria/relatorioServidor";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  const mes = new URL(request.url).searchParams.get("mes");
  const pode = ctx.tenantId && (await podeNoModulo(ctx, "controladoria_painel", "exportar")) && (await podeNoModulo(ctx, "controladoria_honorarios", "ver"));
  if (!ctx.tenantId || !pode || !ehMes(mes)) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  const [r, escritorio] = await Promise.all([relatorioDoMes(ctx.tenantId, mes), getPrisma().tenant.findUnique({ where: { id: ctx.tenantId }, select: { name: true } })]);
  const pdf = await pdfDoRelatorio(r.dados, r.comentario, escritorio?.name ?? "");
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="relatorio-controladoria-${mes}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
