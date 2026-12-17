import { NextResponse } from "next/server";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { resultadoSchema } from "@/lib/bpo/proFrotas/conectado";
import { gravarValidacao } from "@/lib/bpo/proFrotas/servidor";
import { abrirPorta, empresaDoPedido, recusa } from "../porta";

const corpo = z.object({ empresa: z.string(), planilhas: z.array(z.string().max(260)).min(1).max(20), resultado: resultadoSchema });

/** Salva a validação do período; de novo no mesmo período, substitui. */
export async function POST(req: Request) {
  const p = await abrirPorta("agir");
  if (!p.ok) return p.resposta;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return recusa("O resultado chegou incompleto. Valide de novo e tente salvar.", 400);
  const empresa = await empresaDoPedido(p, lido.data.empresa);
  if (empresa instanceof NextResponse) return empresa;
  const r = await gravarValidacao({ tenantId: p.tenantId, userId: p.userId, companyId: empresa.id, planilhas: lido.data.planilhas.join(", "), resultado: lido.data.resultado });
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "pro_frotas.salvar", entityType: "ProFrotasValidacao", entityId: r.id, metadata: { name: empresa.name, periodo: lido.data.resultado.settings.periodEnd, notas: lido.data.resultado.notes.length } });
  return NextResponse.json({ ok: true, ...r });
}
