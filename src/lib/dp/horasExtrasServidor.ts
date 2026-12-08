// A hora extra aprovada na competência, lida e gravada (07/12/2026, MIG-1173,
// etapa 3 do DP único). As regras estão em `horasExtras.ts`.
//
// Dois caminhos levam a hora extra à folha:
// - a aprovação (DP › Horas extras ou a ficha): entra na competência mensal da
//   empresa no mês da hora extra, se ela estiver aberta (ou calculada — volta
//   a aberta, como na rescisão);
// - a abertura da competência (a tela ou a rotina automática) e a escolha da
//   convenção da empresa: entram as aprovadas do mês que ainda esperavam.
// O lançamento leva o id da hora extra (`Dp2Evento.origemId`), e a hora extra
// passa a "Enviada para a folha": nenhum dos caminhos lança duas vezes.
//
// O percentual vem da convenção da empresa do colaborador (08/12/2026): sem
// convenção, a hora extra fica de fora, com o aviso na tela de Horas extras.

import { getPrisma } from "@/lib/prisma";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { garantirRubricas } from "@/lib/dp2/servidor";
import { percentualDaHoraExtraFixa, rubricaDaHoraExtraFixa } from "@/lib/dp2/rubricas";
import {
  diaDaHoraExtra,
  mesDaHoraExtra,
  NOME_DO_DIA,
  ORIGEM_DA_HORA_EXTRA,
  papelDaRubricaDeHoraExtra,
  partesDaHoraExtra,
  type PercentuaisDaConvencao,
  type SituacaoDoLancamento,
} from "./horasExtras";

type Motivo = Exclude<SituacaoDoLancamento, { lancada: true }>["motivo"];

const ddmm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const numOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const pctTexto = (p: number) => `${String(p).replace(".", ",")}%`;

const CAMPOS_DA_CONVENCAO = { nome: true, he50: true, he100: true, heSabado: true, heFeriado: true, heExcedenteHoras: true, heExcedente: true } as const;
type ConvencaoLida = { nome: string; he50: unknown; he100: unknown; heSabado: unknown; heFeriado: unknown; heExcedenteHoras: unknown; heExcedente: unknown };

export function percentuaisDaConvencao(c: ConvencaoLida): PercentuaisDaConvencao {
  return {
    he50: Number(c.he50),
    he100: Number(c.he100),
    heSabado: numOuNulo(c.heSabado),
    heFeriado: numOuNulo(c.heFeriado),
    heExcedenteHoras: numOuNulo(c.heExcedenteHoras),
    heExcedente: numOuNulo(c.heExcedente),
  };
}

/** A convenção da empresa no DP (onde o DP guarda o sindicato), ou nula. */
async function convencaoDaEmpresa(tenantId: string, companyId: string): Promise<ConvencaoLida | null> {
  const cfg = await getPrisma().dp2EmpresaConfig.findFirst({ where: { tenantId, companyId }, select: { convencao: { select: CAMPOS_DA_CONVENCAO } } });
  return cfg?.convencao ?? null;
}

/**
 * A rubrica do percentual. A de percentual fixo nasce na primeira vez, com as
 * incidências e as médias da hora extra de 50% do escritório; a que o
 * escritório desativou não volta sozinha (nula: a hora extra espera).
 */
async function rubricaDoPercentual(tenantId: string, percentual: number, c: PercentuaisDaConvencao): Promise<string | null> {
  const prisma = getPrisma();
  const papel = papelDaRubricaDeHoraExtra(percentual, c);
  const achar = () => prisma.dp2Rubrica.findFirst({ where: { tenantId, papel }, select: { id: true, ativa: true }, orderBy: [{ ativa: "desc" }, { codigo: "asc" }] });
  const existente = await achar();
  if (existente) return existente.ativa ? existente.id : null;
  if (percentualDaHoraExtraFixa(papel) === null) return null;

  const modelo = await prisma.dp2Rubrica.findFirst({
    where: { tenantId, papel: "HE50" },
    select: { incideInss: true, incideFgts: true, incideIrrf: true, mediaFerias: true, mediaDecimo: true, mediaRescisao: true },
  });
  const nova = rubricaDaHoraExtraFixa(percentual, modelo);
  // O código "HE75" pode já ser de uma rubrica livre do escritório: a do motor vai com o 9 na frente.
  const ocupado = await prisma.dp2Rubrica.findFirst({ where: { tenantId, codigo: nova.codigo }, select: { id: true } });
  try {
    const criada = await prisma.dp2Rubrica.create({
      data: {
        tenantId,
        codigo: ocupado ? `9${nova.codigo}` : nova.codigo,
        nome: nova.nome,
        tipo: nova.tipo,
        papel: nova.papel,
        lancamento: nova.lancamento,
        naturezaEsocial: nova.naturezaEsocial,
        incideInss: nova.incideInss,
        incideFgts: nova.incideFgts,
        incideIrrf: nova.incideIrrf,
        mediaFerias: nova.mediaFerias,
        mediaDecimo: nova.mediaDecimo,
        mediaRescisao: nova.mediaRescisao,
        entraNaMedia: nova.mediaFerias || nova.mediaDecimo || nova.mediaRescisao,
      },
      select: { id: true },
    });
    return criada.id;
  } catch (e) {
    // Duas aprovações ao mesmo tempo: a outra criou.
    if (!isPrismaUniqueError(e)) throw e;
    const outra = await achar();
    return outra?.ativa ? outra.id : null;
  }
}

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
  // O percentual é do sindicato: sem a convenção da empresa, não lança.
  const convencao = await convencaoDaEmpresa(tenantId, companyId);
  if (!convencao) return { lancada: false, motivo: "SEM_CONVENCAO" };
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
  const c = percentuaisDaConvencao(convencao);
  const dia = diaDaHoraExtra(he.dayType, he.date);
  const partes = partesDaHoraExtra(c, dia, horas);
  const eventos: { rubricaId: string; horas: number; percentual: number }[] = [];
  for (const p of partes) {
    const rubricaId = await rubricaDoPercentual(tenantId, p.percentual, c);
    if (!rubricaId) return { lancada: false, motivo: "RUBRICA_INATIVA" };
    eventos.push({ rubricaId, horas: p.horas, percentual: p.percentual });
  }
  await prisma.$transaction([
    ...eventos.map((ev) =>
      prisma.dp2Evento.create({
        data: {
          tenantId,
          competenciaId: comp.id,
          personId: he.personId,
          rubricaId: ev.rubricaId,
          quantidade: ev.horas,
          origem: ORIGEM_DA_HORA_EXTRA,
          origemId: he.id,
          observacao: `Hora extra de ${ddmm(he.date)} (${NOME_DO_DIA[dia]}, ${pctTexto(ev.percentual)} pela convenção ${convencao.nome}) aprovada em DP › Horas extras`.slice(0, 255),
          criadoPorId: userId,
        },
      })
    ),
    prisma.overtimeEntry.update({ where: { id: he.id }, data: { status: "ENVIADO_FOLHA" } }),
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: comp.id }, data: { situacao: "ABERTA" } })] : []),
  ]);
  return { lancada: true, competenciaId: comp.id };
}

export type TiradaDaFolha = { ok: true; tirados: number } | { ok: false; fechada: { ano: number; mes: number } };

/**
 * Tira a hora extra da folha (08/12/2026, BUG-1273; a regra em
 * `horasExtras.ts`, "A situação escolhida à mão na ficha"): apaga os
 * lançamentos dela nas competências (a calculada volta a aberta) e, na mesma
 * transação, grava a nova situação ou apaga a hora extra. Se algum lançamento
 * está numa competência fechada, não mexe em nada e devolve o mês dela.
 */
export async function tirarHoraExtraDaFolha(tenantId: string, entryId: string, depois: { situacao: "LANCADO" | "PENDENTE_APROVACAO" | "REPROVADO" } | "excluir"): Promise<TiradaDaFolha> {
  const prisma = getPrisma();
  const eventos = await prisma.dp2Evento.findMany({
    where: { tenantId, origem: ORIGEM_DA_HORA_EXTRA, origemId: entryId },
    select: { id: true, competenciaId: true, competencia: { select: { situacao: true, ano: true, mes: true } } },
  });
  const fechada = eventos.find((e) => e.competencia.situacao === "FECHADA");
  if (fechada) return { ok: false, fechada: { ano: fechada.competencia.ano, mes: fechada.competencia.mes } };
  const calculadas = [...new Set(eventos.filter((e) => e.competencia.situacao === "CALCULADA").map((e) => e.competenciaId))];
  await prisma.$transaction([
    ...(eventos.length > 0 ? [prisma.dp2Evento.deleteMany({ where: { tenantId, id: { in: eventos.map((e) => e.id) } } })] : []),
    ...calculadas.map((id) => prisma.dp2Competencia.update({ where: { id }, data: { situacao: "ABERTA" } })),
    depois === "excluir" ? prisma.overtimeEntry.delete({ where: { id: entryId } }) : prisma.overtimeEntry.update({ where: { id: entryId }, data: { status: depois.situacao } }),
  ]);
  return { ok: true, tirados: eventos.length };
}

/**
 * Por que cada hora extra aprovada ainda não entrou na folha (só lê): a lista
 * "Aprovadas, fora da folha" da tela de Horas extras.
 */
export async function motivosDaEspera(
  tenantId: string,
  entradas: readonly { id: string; date: Date; overtimeHours: unknown; personId: string }[]
): Promise<Map<string, Motivo>> {
  const motivos = new Map<string, Motivo>();
  if (entradas.length === 0) return motivos;
  const prisma = getPrisma();
  const vinculos = new Map(
    (await prisma.dp2Vinculo.findMany({ where: { tenantId, personId: { in: [...new Set(entradas.map((e) => e.personId))] } }, select: { personId: true, companyId: true } })).map((v) => [v.personId, v.companyId])
  );
  const empresas = [...new Set(vinculos.values())];
  const [comps, configs] = await Promise.all([
    prisma.dp2Competencia.findMany({
      where: { tenantId, tipo: "MENSAL", companyId: { in: empresas } },
      select: { companyId: true, ano: true, mes: true, situacao: true },
    }),
    prisma.dp2EmpresaConfig.findMany({ where: { tenantId, companyId: { in: empresas } }, select: { companyId: true, convencaoId: true } }),
  ]);
  const comConvencao = new Set(configs.filter((c) => c.convencaoId).map((c) => c.companyId));
  for (const e of entradas) {
    const empresa = vinculos.get(e.personId);
    if (!(Number(e.overtimeHours ?? 0) > 0)) motivos.set(e.id, "SEM_HORAS");
    else if (!empresa) motivos.set(e.id, "SEM_CONTRATO");
    else if (!comConvencao.has(empresa)) motivos.set(e.id, "SEM_CONVENCAO");
    else {
      const { ano, mes } = mesDaHoraExtra(e.date);
      const c = comps.find((x) => x.companyId === empresa && x.ano === ano && x.mes === mes);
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

/**
 * A empresa ganhou (ou trocou) a convenção: as aprovadas que esperavam por ela
 * entram nas competências mensais que não estão fechadas. Devolve quantas.
 */
export async function lancarHorasExtrasDaEmpresa(tenantId: string, companyId: string, userId: string | null): Promise<number> {
  const comps = await getPrisma().dp2Competencia.findMany({
    where: { tenantId, companyId, tipo: "MENSAL", situacao: { not: "FECHADA" } },
    select: { id: true },
    take: 24,
  });
  let n = 0;
  for (const c of comps) n += await lancarHorasExtrasDaCompetencia(tenantId, c.id, userId);
  return n;
}
