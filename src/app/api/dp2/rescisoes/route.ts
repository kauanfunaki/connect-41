import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { documentoDaRescisao, lerDocumentoDaRescisao } from "@/lib/dp2/documentosDeFeriasERescisao";
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { getPrisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// O TRCT com a quitação, a carta do aviso prévio e os dados do seguro-desemprego, em PDF (17/12/2026, FUN-1277).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const tipo = lerDocumentoDaRescisao(url.searchParams.get("tipo"));
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_rescisoes", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  if (!tipo) return NextResponse.json({ error: "Escolha o documento." }, { status: 400 });
  const registro = await getPrisma().dp2Rescisao.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { companyId: true, personId: true } });
  if (!registro) return NextResponse.json({ error: "Registro não encontrado." }, { status: 404 });
  const foraDoFoco = await recusaDoDp2(ctx, [registro.companyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  // O aviso não traz valor; os outros trazem o salário (src/lib/dp2/salarioRestrito.ts).
  if (tipo !== "AVISO_PREVIO") {
    const restrito = await salarioRestritoNoModulo(ctx, "dp2_rescisoes", registro.companyId);
    if (restrito) return NextResponse.json({ error: TEXTO_DO_SALARIO_RESTRITO[restrito] }, { status: 403 });
  }
  const doc = await documentoDaRescisao(ctx.tenantId, id, tipo);
  if (!doc.ok) return NextResponse.json({ error: doc.erro }, { status: doc.status });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "folha.download.documento_rescisao", metadata: { personId: registro.personId, companyId: registro.companyId, tipo, arquivo: doc.nome } });
  return new NextResponse(new Uint8Array(doc.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.nome)}`,
      "Cache-Control": "no-store",
      ...(doc.faltas.length ? { "X-Faltas": encodeURIComponent(doc.faltas.join("; ")) } : {}),
    },
  });
}
