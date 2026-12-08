// A hora extra aprovada na competência, lida e gravada (07/12/2026, MIG-1173,
// etapa 3 do DP único). As regras estão em `horasExtras.ts`.
//
// Dois caminhos levam a hora extra à folha:
// - a aprovação (DP › Horas extras ou a ficha): entra na competência mensal da
//   empresa no mês da hora extra, se ela estiver aberta (ou calculada — volta
//   a aberta, como na rescisão);
// - a abertura da competência (a tela ou a rotina automática): entram as
//   aprovadas do mês que ainda esperavam por ela.
// O lançamento leva o id da hora extra (`Dp2Evento.origemId`), e a hora extra
// passa a "Enviada para a folha": nenhum dos dois caminhos lança duas vezes.

import { getPrisma } from "@/lib/prisma";
import { garantirRubricas } from "@/lib/dp2/servidor";
import { mesDaHoraExtra, ORIGEM_DA_HORA_EXTRA, papelDaHoraExtra, type SituacaoDoLancamento } from "./horasExtras";

const ddmm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** Lança a hora extra aprovada na competência do mês, se der. */
export async function lancarHoraExtraNaFolha(tenantId: string, entryId: string, userId: string | null): Promise<SituacaoDoLancamento> {
  const prisma = getPrisma();
  const he = await prisma.overtimeEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      id: true,
      status: true,
      date: true,
      dayType: true,
      additionalRate: true,
      overtimeHours: true,
      personId: true,
      person: { select: { currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } },
    },
  });
  if (!he || he.status !== "APROVADO") return { lancada: false, motivo: he?.status === "ENVIADO_FOLHA" ? "JA_LANCADA" : "NAO_APROVADA" };
  const horas = he.overtimeHours === null ? 0 : Number(he.overtimeHours);
  if (horas <= 0) return { lancada: false, motivo: "SEM_HORAS" };
  if (!he.person.dp2Vinculo) return { lancada: false, motivo: "SEM_CONTRATO" };
  const companyId = he.person.dp2Vinculo.companyId ?? he.person.currentCompanyId;
  if (!companyId) return { lancada: false, motivo: "SEM_EMPRESA" };
  const { ano, mes } = mesDaHoraExtra(he.date);
  const comp = await prisma.dp2Competencia.findFirst({ where: { tenantId, companyId, ano, mes, tipo: "MENSAL" }, select: { id: true, situacao: true } });
  if (!comp) return { lancada: false, motivo: "SEM_COMPETENCIA" };
  if (comp.situacao === "FECHADA") return { lancada: false, motivo: "COMPETENCIA_FECHADA" };

  const ja = await prisma.dp2Evento.findFirst({ where: { tenantId, origem: ORIGEM_DA_HORA_EXTRA, origemId: he.id }, select: { id: true } });
  if (ja) {
    await prisma.overtimeEntry.update({ where: { id: he.id }, data: { status: "ENVIADO_FOLHA" } });
    return { lancada: false, motivo: "JA_LANCADA" };
  }
  await garantirRubricas(tenantId);
  const papel = papelDaHoraExtra(he.dayType, he.additionalRate === null ? null : Number(he.additionalRate));
  const rubrica = await prisma.dp2Rubrica.findFirst({ where: { tenantId, papel, ativa: true }, select: { id: true }, orderBy: { codigo: "asc" } });
  if (!rubrica) return { lancada: false, motivo: "SEM_COMPETENCIA" };
  await prisma.$transaction([
    prisma.dp2Evento.create({
      data: {
        tenantId,
        competenciaId: comp.id,
        personId: he.personId,
        rubricaId: rubrica.id,
        quantidade: horas,
        origem: ORIGEM_DA_HORA_EXTRA,
        origemId: he.id,
        observacao: `Hora extra de ${ddmm(he.date)} aprovada em DP › Horas extras`,
        criadoPorId: userId,
      },
    }),
    prisma.overtimeEntry.update({ where: { id: he.id }, data: { status: "ENVIADO_FOLHA" } }),
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: comp.id }, data: { situacao: "ABERTA" } })] : []),
  ]);
  return { lancada: true, competenciaId: comp.id };
}

/**
 * Por que cada hora extra aprovada ainda não entrou na folha (só lê): a lista
 * "Aprovadas, fora da folha" da tela de Horas extras.
 */
export async function motivosDaEspera(
  tenantId: string,
  entradas: readonly { id: string; date: Date; overtimeHours: unknown; personId: string }[]
): Promise<Map<string, Exclude<SituacaoDoLancamento, { lancada: true }>["motivo"]>> {
  const motivos = new Map<string, Exclude<SituacaoDoLancamento, { lancada: true }>["motivo"]>();
  if (entradas.length === 0) return motivos;
  const prisma = getPrisma();
  const vinculos = new Map(
    (await prisma.dp2Vinculo.findMany({ where: { tenantId, personId: { in: [...new Set(entradas.map((e) => e.personId))] } }, select: { personId: true, companyId: true } })).map((v) => [v.personId, v.companyId])
  );
  const comps = await prisma.dp2Competencia.findMany({
    where: { tenantId, tipo: "MENSAL", companyId: { in: [...new Set(vinculos.values())] } },
    select: { companyId: true, ano: true, mes: true, situacao: true },
  });
  for (const e of entradas) {
    if (!(Number(e.overtimeHours ?? 0) > 0)) motivos.set(e.id, "SEM_HORAS");
    else if (!vinculos.has(e.personId)) motivos.set(e.id, "SEM_CONTRATO");
    else {
      const { ano, mes } = mesDaHoraExtra(e.date);
      const c = comps.find((x) => x.companyId === vinculos.get(e.personId) && x.ano === ano && x.mes === mes);
      motivos.set(e.id, !c ? "SEM_COMPETENCIA" : c.situacao === "FECHADA" ? "COMPETENCIA_FECHADA" : "JA_LANCADA");
    }
  }
  return motivos;
}

/**
 * As horas extras aprovadas do mês da competência que ainda esperavam por ela
 * (aberta agora). Devolve quantas entraram.
 */
export async function lancarHorasExtrasDaCompetencia(tenantId: string, competenciaId: string, userId: string | null): Promise<number> {
  const prisma = getPrisma();
  const comp = await prisma.dp2Competencia.findFirst({ where: { id: competenciaId, tenantId, tipo: "MENSAL" }, select: { companyId: true, ano: true, mes: true } });
  if (!comp) return 0;
  const inicio = new Date(Date.UTC(comp.ano, comp.mes - 1, 1));
  const fim = new Date(Date.UTC(comp.ano, comp.mes, 1));
  const aprovadas = await prisma.overtimeEntry.findMany({
    where: { tenantId, status: "APROVADO", date: { gte: inicio, lt: fim }, person: { dp2Vinculo: { companyId: comp.companyId } } },
    select: { id: true },
    take: 2000,
  });
  let n = 0;
  for (const a of aprovadas) if ((await lancarHoraExtraNaFolha(tenantId, a.id, userId)).lancada) n++;
  return n;
}
