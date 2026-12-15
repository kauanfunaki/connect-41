// A gravação da saída pelo S-2399 aceito, e a volta pelo S-3000 (15/12/2026,
// BUG-1364). As regras estão em saidaSemVinculo.ts.

import type { Prisma } from "@/generated/prisma/client";
import { logAudit } from "@/lib/audit";
import { dadosDoDesligamento, DESFAZ_O_DESLIGAMENTO } from "@/lib/dp/ciclo";
import { ambienteDoXml } from "./ambiente";
import { decidirSaida, terminoDoXml, type PessoaDaSaida, type SaidaPeloEsocial } from "./saidaSemVinculo";

type EventoAceito = { id: string; tipo: string; xml: string; companyId: string; personId: string | null; alvoId: string | null };

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

async function pessoaDaSaida(tx: Prisma.TransactionClient, tenantId: string, personId: string): Promise<PessoaDaSaida | null> {
  const p = await tx.person.findFirst({
    where: { id: personId, tenantId },
    select: { name: true, currentCompanyId: true, admissionDate: true, dismissalDate: true, dp2Vinculo: { select: { categoria: true } } },
  });
  return p ? { nome: p.name, companyId: p.currentCompanyId, admissao: iso(p.admissionDate), desligamento: iso(p.dismissalDate), categoria: p.dp2Vinculo?.categoria ?? null } : null;
}

/** As folhas a partir do mês do término: a calculada volta a aberta, como na rescisão; a fechada só é citada. */
async function reabrirCalculos(tx: Prisma.TransactionClient, tenantId: string, companyId: string, data: string): Promise<string[]> {
  const ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7));
  const folhas = await tx.dp2Competencia.findMany({
    where: { tenantId, companyId, tipo: "MENSAL", OR: [{ ano: { gt: ano } }, { ano, mes: { gte: mes } }] },
    select: { id: true, ano: true, mes: true, situacao: true },
    orderBy: [{ ano: "asc" }, { mes: "asc" }],
  });
  const calculadas = folhas.filter((f) => f.situacao === "CALCULADA").map((f) => f.id);
  if (calculadas.length) await tx.dp2Competencia.updateMany({ where: { id: { in: calculadas }, tenantId }, data: { situacao: "ABERTA" } });
  return folhas.filter((f) => f.situacao === "FECHADA").map((f) => `${String(f.mes).padStart(2, "0")}/${f.ano}`);
}

/** O vínculo volta ao fim da lista da API, como na rescisão (BUG-1273). */
const tocarVinculo = (tx: Prisma.TransactionClient, tenantId: string, personId: string) => tx.dp2Vinculo.updateMany({ where: { personId, tenantId }, data: { updatedAt: new Date() } });

async function gravar(tx: Prisma.TransactionClient, tenantId: string, ev: { xml: string; companyId: string; personId: string }): Promise<SaidaPeloEsocial | null> {
  const p = await pessoaDaSaida(tx, tenantId, ev.personId);
  if (!p) return null;
  const d = decidirSaida(ev, p);
  if (!d.gravar) return { personId: ev.personId, nome: p.nome, efeito: "NAO_GRAVADA", data: null, motivo: d.motivo, fechadas: [] };
  await tx.person.update({ where: { id: ev.personId }, data: dadosDoDesligamento(dia(d.data)) });
  await tocarVinculo(tx, tenantId, ev.personId);
  return { personId: ev.personId, nome: p.nome, efeito: "GRAVADA", data: d.data, motivo: null, fechadas: await reabrirCalculos(tx, tenantId, ev.companyId, d.data) };
}

async function desfazer(tx: Prisma.TransactionClient, tenantId: string, alvoId: string): Promise<SaidaPeloEsocial | null> {
  const alvo = await tx.dp2EventoEsocial.findFirst({ where: { id: alvoId, tenantId, tipo: "S-2399" }, select: { id: true, xml: true, companyId: true, personId: true } });
  const data = alvo ? terminoDoXml(alvo.xml) : null;
  if (!alvo?.personId || !data || ambienteDoXml(alvo.xml) !== "1") return null;
  const personId = alvo.personId;
  // Com rescisão gravada, a saída é dela.
  if (await tx.dp2Rescisao.findFirst({ where: { tenantId, personId }, select: { id: true } })) return null;
  const p = await pessoaDaSaida(tx, tenantId, personId);
  const r = await tx.person.updateMany({ where: { id: personId, tenantId, currentCompanyId: alvo.companyId, dismissalDate: dia(data) }, data: DESFAZ_O_DESLIGAMENTO });
  if (!p || r.count === 0) return null;
  // Sobrou outro S-2399 aceito da pessoa na empresa: a saída passa a ser a dele.
  const outro = await tx.dp2EventoEsocial.findFirst({
    where: { tenantId, companyId: alvo.companyId, personId, tipo: "S-2399", situacao: "ACEITO", id: { not: alvo.id } },
    orderBy: { createdAt: "desc" },
    select: { xml: true },
  });
  const deOutro = outro ? await gravar(tx, tenantId, { xml: outro.xml, companyId: alvo.companyId, personId }) : null;
  if (deOutro?.efeito === "GRAVADA") return deOutro;
  await tocarVinculo(tx, tenantId, personId);
  return { personId, nome: p.nome, efeito: "DESFEITA", data, motivo: null, fechadas: await reabrirCalculos(tx, tenantId, alvo.companyId, data) };
}

/**
 * O que o evento que acabou de ser aceito faz na ficha, dentro da mesma
 * transação do recibo: ou os dois entram, ou nenhum. Nulo = não é caso de saída.
 */
export async function saidaPeloEventoAceito(tx: Prisma.TransactionClient, tenantId: string, ev: EventoAceito): Promise<SaidaPeloEsocial | null> {
  if (ev.tipo === "S-2399" && ev.personId) return gravar(tx, tenantId, { xml: ev.xml, companyId: ev.companyId, personId: ev.personId });
  if (ev.tipo === "S-3000" && ev.alvoId) return desfazer(tx, tenantId, ev.alvoId);
  return null;
}

/** A Auditoria das saídas gravadas e desfeitas, uma por pessoa. */
export async function auditarSaidas(a: { tenantId: string; userId: string }, saidas: readonly SaidaPeloEsocial[]) {
  for (const s of saidas) {
    if (s.efeito === "NAO_GRAVADA") continue;
    await logAudit({
      tenantId: a.tenantId,
      userId: a.userId,
      action: s.efeito === "GRAVADA" ? "folha.saida_pelo_esocial" : "folha.saida_pelo_esocial_desfeita",
      entityType: "Person",
      entityId: s.personId,
      metadata: { nome: s.nome, data: s.data },
    });
  }
}
