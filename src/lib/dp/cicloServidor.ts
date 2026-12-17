// O ciclo do colaborador no DP único, lido do banco (07/12/2026, MIG-1173,
// etapa 2). As regras puras estão em `ciclo.ts`; aqui, as consultas que a
// Agenda, os alertas, os Indicadores de RH, o Meu dia, a Home, os gatilhos do
// Quadro e a Ceci fazem às férias, afastamentos e rescisões gravados no DP.
//
// O recorte por empresa é a empresa da gravação (`companyId` das férias e da
// rescisão) e, no afastamento, a do S-2230 (`Dp2EventoEsocial.companyId`,
// a empresa em que o DP gerou o evento).

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { afastamentosDosXml } from "@/lib/dp2/afastamentos";
import { avisosDasEmpresas } from "@/lib/dp2/servidor";
import type { Aviso } from "@/lib/dp2/avisos";
import { historicoDeFerias } from "@/lib/dp2/historicoAnteriorServidor";
import { afastamentoAbertoNoDia, emGozoNoDia, periodosEmAberto, rescisaoEmAndamento, type AfastamentoDoDp, type PeriodoEmAberto, type SituacaoNoDp } from "./ciclo";

const PESSOA = { select: { id: true, number: true, name: true, currentCompanyId: true, currentCompany: { select: { id: true, name: true, displayName: true } } } } as const;

export type FiltroDoCiclo = {
  /** Só estas empresas; ausente = o escritório inteiro. */
  companyIds?: readonly string[];
  personIds?: readonly string[];
};

const daEmpresa = (f: FiltroDoCiclo) => (f.companyIds ? { companyId: { in: [...f.companyIds] } } : {});
const daPessoa = (f: FiltroDoCiclo) => (f.personIds ? { personId: { in: [...f.personIds] } } : {});

// ─── Férias ─────────────────────────────────────────────────────────────────

/** As férias gravadas no DP, com a pessoa; o filtro extra é o `where` do Prisma (início do gozo, gravação). */
export async function feriasDoDp(tenantId: string, f: FiltroDoCiclo = {}, extra: Prisma.Dp2FeriasWhereInput = {}, take = 500) {
  return getPrisma().dp2Ferias.findMany({
    where: { tenantId, ...daEmpresa(f), ...daPessoa(f), ...extra },
    orderBy: [{ inicioGozo: "asc" }, { id: "asc" }],
    take,
    select: { id: true, companyId: true, personId: true, inicioGozo: true, diasGozo: true, diasAbono: true, createdAt: true, person: PESSOA },
  });
}

export type PessoaComFeriasEmAberto = {
  personId: string;
  number: number;
  nome: string;
  companyId: string | null;
  empresa: { id: string; name: string; displayName: string | null } | null;
  periodos: PeriodoEmAberto[];
  /** As férias já marcadas (gozo a partir de hoje), para separar "programadas" de "a programar". */
  proximoGozo: Date | null;
};

/**
 * Quem tem férias em aberto no dia `ref`: o período aquisitivo completo com
 * saldo (a gozar ou em dobro), pelas férias gravadas no DP. Só colaboradores
 * com contrato no DP (`Dp2Vinculo`) e não desligados — os de sem contrato não
 * entram no cálculo da folha, e as férias deles não têm onde ser gravadas.
 */
export async function feriasEmAbertoDoDp(tenantId: string, f: FiltroDoCiclo = {}, ref: Date = new Date()): Promise<PessoaComFeriasEmAberto[]> {
  const vinculos = await getPrisma().dp2Vinculo.findMany({
    where: {
      tenantId,
      ...daEmpresa(f),
      ...daPessoa(f),
      person: { type: "COLABORADOR", active: true, admissionDate: { not: null }, OR: [{ dismissalDate: null }, { dismissalDate: { gt: ref } }] },
    },
    select: {
      companyId: true,
      person: {
        select: {
          id: true,
          number: true,
          name: true,
          admissionDate: true,
          dismissalDate: true,
          currentCompany: { select: { id: true, name: true, displayName: true } },
          dp2Ferias: { select: { aquisitivoInicio: true, aquisitivoFim: true, inicioGozo: true, diasGozo: true, diasAbono: true, faltas: true, terco: true, tercoAbono: true, createdAt: true } },
        },
      },
    },
    take: 5000,
  });
  const dia = (d: Date) => d.toISOString().slice(0, 10);
  const historico = await historicoDeFerias(tenantId, vinculos.map((v) => v.person.id));
  const saida: PessoaComFeriasEmAberto[] = [];
  for (const v of vinculos) {
    const p = v.person;
    const periodos = periodosEmAberto(
      {
        admissao: p.admissionDate,
        desligamento: p.dismissalDate,
        historico: historico.get(p.id),
        ferias: p.dp2Ferias.map((x) => ({
          aquisitivoInicio: dia(x.aquisitivoInicio),
          aquisitivoFim: dia(x.aquisitivoFim),
          diasGozo: x.diasGozo,
          diasAbono: x.diasAbono,
          faltas: x.faltas,
          terco: Number(x.terco),
          tercoAbono: Number(x.tercoAbono),
          inicioGozo: x.inicioGozo,
          gravadaEm: x.createdAt,
        })),
      },
      ref
    );
    const proximos = p.dp2Ferias.map((x) => x.inicioGozo).filter((d) => d >= ref).sort((a, b) => a.getTime() - b.getTime());
    if (periodos.length === 0 && proximos.length === 0) continue;
    saida.push({ personId: p.id, number: p.number, nome: p.name, companyId: v.companyId, empresa: p.currentCompany, periodos, proximoGozo: proximos[0] ?? null });
  }
  return saida;
}

// ─── Rescisões ──────────────────────────────────────────────────────────────

/** As rescisões gravadas no DP, com a pessoa. */
export async function rescisoesDoDp(tenantId: string, f: FiltroDoCiclo = {}, extra: Prisma.Dp2RescisaoWhereInput = {}, take = 500) {
  return getPrisma().dp2Rescisao.findMany({
    where: { tenantId, ...daEmpresa(f), ...daPessoa(f), ...extra },
    orderBy: [{ desligamento: "asc" }, { id: "asc" }],
    take,
    select: { id: true, companyId: true, personId: true, desligamento: true, motivo: true, aviso: true, dataPagamento: true, liquido: true, createdAt: true, person: PESSOA },
  });
}

// ─── Afastamentos ───────────────────────────────────────────────────────────

export type AfastamentoDaPessoaNoDp = AfastamentoDoDp & {
  /** O primeiro S-2230 do afastamento: o id e quando foi gerado (a "data de lançamento"). */
  eventoId: string;
  lancadoEm: Date;
  personId: string;
  number: number;
  nome: string;
  companyId: string | null;
  empresa: { id: string; name: string; displayName: string | null } | null;
};

/**
 * Os afastamentos do DP: os S-2230 gerados em DP › eSocial (o recusado e o
 * excluído ficam de fora), juntos por pessoa e início — o mesmo início com o
 * fim informado depois vale o mais recente, como no cálculo da folha
 * (`afastamentosDosXml`). O recorte por empresa é a do evento.
 */
export async function afastamentosDoDp(tenantId: string, f: FiltroDoCiclo = {}, extra: Prisma.Dp2EventoEsocialWhereInput = {}): Promise<AfastamentoDaPessoaNoDp[]> {
  const prisma = getPrisma();
  const eventos = await prisma.dp2EventoEsocial.findMany({
    where: {
      tenantId,
      tipo: "S-2230",
      situacao: { notIn: ["REJEITADO", "EXCLUIDO", "TESTE"] },
      ...(f.companyIds ? { companyId: { in: [...f.companyIds] } } : {}),
      personId: f.personIds ? { in: [...f.personIds] } : { not: null },
      ...extra,
    },
    select: { id: true, personId: true, xml: true, createdAt: true },
    orderBy: { createdAt: "asc" },
    take: 5000,
  });
  if (eventos.length === 0) return [];
  const ids = [...new Set(eventos.map((e) => e.personId!).filter(Boolean))];
  const pessoas = await prisma.person.findMany({
    where: { tenantId, id: { in: ids } },
    ...PESSOA,
  });
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const saida: AfastamentoDaPessoaNoDp[] = [];
  for (const personId of ids) {
    const p = porId.get(personId);
    if (!p) continue;
    const daPessoaEventos = eventos.filter((e) => e.personId === personId);
    for (const a of afastamentosDosXml(daPessoaEventos.map((e) => e.xml))) {
      const primeiro = daPessoaEventos.find((e) => e.xml.includes(`<dtIniAfast>${a.inicio}</dtIniAfast>`)) ?? daPessoaEventos[0];
      saida.push({ ...a, eventoId: primeiro.id, lancadoEm: primeiro.createdAt, personId, number: p.number, nome: p.name, companyId: p.currentCompanyId, empresa: p.currentCompany });
    }
  }
  return saida.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

// ─── A situação do dia ──────────────────────────────────────────────────────

/** O gozo mais longo que o DP grava é de 30 dias; a janela de busca do início folga. */
const JANELA_DO_GOZO_DIAS = 60;

/**
 * Quem está de férias ou afastado no dia ("AAAA-MM-DD"), entre as pessoas
 * pedidas (08/12/2026, BUG-1273; a regra em `ciclo.ts`, "A situação do dia").
 * O afastamento vence as férias quando os dois caem no dia.
 */
export async function situacoesNoDiaDoDp(tenantId: string, personIds: readonly string[], dia: string): Promise<Map<string, SituacaoNoDp>> {
  const situacoes = new Map<string, SituacaoNoDp>();
  const ids = [...new Set(personIds)];
  if (ids.length === 0) return situacoes;
  const ate = new Date(`${dia}T00:00:00.000Z`);
  const desde = new Date(ate.getTime() - JANELA_DO_GOZO_DIAS * 86_400_000);
  const [ferias, afastamentos] = await Promise.all([
    getPrisma().dp2Ferias.findMany({ where: { tenantId, personId: { in: ids }, inicioGozo: { gte: desde, lte: ate } }, select: { personId: true, inicioGozo: true, diasGozo: true } }),
    afastamentosDoDp(tenantId, { personIds: ids }),
  ]);
  for (const f of ferias) if (emGozoNoDia(f.inicioGozo, f.diasGozo, dia)) situacoes.set(f.personId, "EM_FERIAS");
  for (const a of afastamentos) if (afastamentoAbertoNoDia(a, dia)) situacoes.set(a.personId, "AFASTADO");
  return situacoes;
}

// ─── Avisos ─────────────────────────────────────────────────────────────────

/**
 * Os avisos de vencimento do DP (férias, contrato, ASO periódico, documentos…)
 * das empresas pedidas — ou de todas as que têm contrato no DP —, como o
 * Painel do DP e o sino os montam (`avisosDasEmpresas`).
 */
export async function avisosDoDp(tenantId: string, hoje: string, companyIds?: readonly string[]): Promise<Aviso[]> {
  const ids =
    companyIds ??
    (await getPrisma().dp2Vinculo.findMany({ where: { tenantId }, select: { companyId: true }, distinct: ["companyId"] })).map((v) => v.companyId);
  return avisosDasEmpresas(tenantId, ids, hoje);
}

/**
 * As rescisões gravadas ainda sem pagamento, no prazo de "em andamento"
 * (`rescisaoEmAndamento`): a lista da Home, do Meu dia e da Ceci.
 */
export async function rescisoesEmAndamentoDoDp(tenantId: string, f: FiltroDoCiclo = {}, hoje: Date = new Date()) {
  const gravadas = await rescisoesDoDp(tenantId, f, { dataPagamento: null, desligamento: { gte: new Date(hoje.getTime() - 45 * 86_400_000) } }, 1000);
  return gravadas.filter((r) => rescisaoEmAndamento(r.desligamento, r.dataPagamento, hoje));
}

// ─── Contrato ───────────────────────────────────────────────────────────────

export type ContratoGarantido = { criado: true } | { criado: false; motivo: "JA_TEM" | "SEM_EMPRESA" | "SEM_SALARIO" | "NAO_ENCONTRADA" };

/**
 * A admissão termina no contrato (decisão 2): a pessoa colaboradora com
 * empresa ganha o `Dp2Vinculo`, com o salário da ficha (ou o que quem admite
 * informou). Sem salário, o contrato fica para o DP completar em DP ›
 * Colaboradores ("Sem contrato", fora do cálculo) — um contrato de salário
 * zero entraria na folha calculando nada.
 */
export async function garantirContratoDoDp(
  tenantId: string,
  personId: string,
  opcoes: { salario?: number | null; tx?: Prisma.TransactionClient } = {}
): Promise<ContratoGarantido> {
  const db = opcoes.tx ?? getPrisma();
  const p = await db.person.findFirst({
    where: { id: personId, tenantId, type: "COLABORADOR" },
    select: { id: true, currentCompanyId: true, currentSalary: true, dp2Vinculo: { select: { id: true } } },
  });
  if (!p) return { criado: false, motivo: "NAO_ENCONTRADA" };
  if (p.dp2Vinculo) return { criado: false, motivo: "JA_TEM" };
  if (!p.currentCompanyId) return { criado: false, motivo: "SEM_EMPRESA" };
  const salario = p.currentSalary !== null && Number(p.currentSalary) > 0 ? Number(p.currentSalary) : opcoes.salario && opcoes.salario > 0 ? opcoes.salario : null;
  if (salario === null) return { criado: false, motivo: "SEM_SALARIO" };
  await db.dp2Vinculo.create({ data: { tenantId, companyId: p.currentCompanyId, personId: p.id, salarioBase: salario } });
  return { criado: true };
}
