import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { abrirValidacao } from "@/lib/bpo/proFrotas/servidor";
import { abrirPorta, empresaDoPedido, recusa } from "../../porta";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Contexto) {
  const p = await abrirPorta("ver");
  if (!p.ok) return p.resposta;
  const v = await abrirValidacao(p.tenantId, (await params).id);
  if (!v) return recusa("Esta validação não existe mais.", 404);
  const empresa = await empresaDoPedido(p, v.companyId);
  if (empresa instanceof NextResponse) return empresa;
  return NextResponse.json({ resultado: v.resultado }, { headers: { "Cache-Control": "no-store" } });
}

/** Excluir devolve as notas dela às pendentes do período seguinte. */
export async function DELETE(_req: Request, { params }: Contexto) {
  const p = await abrirPorta("gerir");
  if (!p.ok) return p.resposta;
  const { id } = await params;
  const prisma = getPrisma();
  const v = await prisma.proFrotasValidacao.findFirst({ where: { id, tenantId: p.tenantId }, select: { companyId: true, periodEnd: true } });
  if (!v) return recusa("Esta validação não existe mais.", 404);
  const empresa = await empresaDoPedido(p, v.companyId);
  if (empresa instanceof NextResponse) return empresa;
  await prisma.proFrotasValidacao.deleteMany({ where: { id, tenantId: p.tenantId } });
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "pro_frotas.excluir", entityType: "ProFrotasValidacao", entityId: id, metadata: { name: empresa.name, periodo: v.periodEnd.toISOString().slice(0, 10) } });
  return NextResponse.json({ ok: true });
}
