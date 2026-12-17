// Os dados dos Indicadores de RH: a tela (`carregarIndicadoresRH`) e a
// exportação em PDF/Excel (`getIndicadoresRH`), que reaproveita as mesmas
// consultas para não duplicar o cálculo.
//
// 05/11/2026 (opção A da tela 9): a tela passou a 4 números e 4 gráficos mês a
// mês. As contas ficam em `indicadoresRHMensal.ts` (puras, com teste); aqui só
// o banco. Uma espera só: tudo num `Promise.all`, e a permissão de ver salário
// chega de quem chama, em vez de ser consultada de novo aqui dentro.
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { AVISO_DAS_FERIAS_DIAS } from "@/lib/home/paineis";
import { afastamentosDoDp } from "@/lib/dp/cicloServidor";
import { diasAusentesNaJanela } from "@/lib/dp/ciclo";
import { ausenciasDoDpNaJanela } from "@/lib/dp2/ausenciasServidor";
import { nomeExibicao } from "@/lib/companyName";
import {
  absenteismo,
  diasUteisDosUltimos,
  feriasMensais,
  funilDoPeriodo,
  horasExtrasMensais,
  mesesDaJanela,
  noQuadroHoje,
  quadroMensal,
  tempoMedioDeContratacao,
  turnover,
  variacaoDoQuadro,
  type EtapaDoFunil,
  type Mes,
  type MesDasFerias,
  type MesDoQuadro,
} from "@/lib/indicadoresRHMensal";
import { filtrosDoRecorte, type RecorteDeEmpresas } from "@/lib/indicadoresRHRecorte";

/** Quantos meses a tela guarda: o turnover é de 12, e os gráficos mostram 6 ou 12. */
export const MESES_DO_HISTORICO = 12;
/** O funil é do trimestre: o mês atual e os dois anteriores. */
const MESES_DO_FUNIL = 3;
/** Absenteísmo e (na exportação) as contagens antigas: os últimos 30 dias. */
const DIAS_RECENTES = 30;

export type IndicadoresRH = {
  meses: Mes[];
  quadro: MesDoQuadro[];
  headcount: number;
  /** Headcount de hoje menos o do fim do mês de 6 meses atrás. */
  variacao6m: number | null;
  /** Turnover dos 12 meses, em %. */
  turnover12m: number | null;
  absenteismo: { pct: number | null; diasPerdidos: number };
  vagasAbertas: number;
  /** Dias, em média, entre a candidatura e a contratação (todas as contratações com data). */
  tempoDeContratacao: number | null;
  ferias: MesDasFerias[];
  horasExtras: { mes: Mes; horas: number }[];
  funil: { meses: Mes[]; etapas: EtapaDoFunil[]; reprovadas: number; desistentes: number };
  /** Só para quem vê salário; `null` para os outros. */
  /** Os benefícios do DP atual saíram com as tabelas (etapa 5 do DP único): o VR e o VA são rubrica fixa do contrato e entram nos descontos da folha. */
  custos: { folha: number } | null;
};

function diasAtras(agora: Date, dias: number): Date {
  const d = new Date(agora);
  d.setDate(d.getDate() - dias);
  return d;
}

/** O primeiro instante do mês em São Paulo (fixo em -03:00, sem horário de verão). */
function inicioDoMes(mes: Mes): Date {
  return new Date(`${mes}-01T00:00:00-03:00`);
}

export async function carregarIndicadoresRH(
  ctx: AuthContext,
  {
    veSalario,
    agora = new Date(),
    recorte = null,
  }: {
    /** Pode ser a promessa da permissão: só as duas somas de custo esperam por ela. */
    veSalario: boolean | Promise<boolean>;
    agora?: Date;
    /** As empresas que entram na conta (06/12/2026, MEL-1142); `null` = todas. */
    recorte?: RecorteDeEmpresas;
  }
): Promise<IndicadoresRH> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const f = filtrosDoRecorte(recorte);
  const meses = mesesDaJanela(agora, MESES_DO_HISTORICO);
  const desde = inicioDoMes(meses[0]);
  const mesesDoFunil = meses.slice(-MESES_DO_FUNIL);
  const recentes = diasAtras(agora, DIAS_RECENTES);
  const hojeIso = agora.toISOString().slice(0, 10);
  const deIso = recentes.toISOString().slice(0, 10);

  const [pessoas, ausencias, atestadosEFaltas, horas, vagasAbertas, contratadas, ferias, candidaturas, folha] = await Promise.all([
    // Só quem pode aparecer na janela: no quadro hoje, ou que entrou ou saiu
    // dentro dela. Quem saiu antes dela não muda nenhum ponto.
    prisma.person.findMany({
      where: {
        tenantId,
        type: "COLABORADOR",
        ...f.pessoa,
        OR: [{ active: true, employmentStatus: { not: "DESLIGADO" } }, { dismissalDate: { gte: desde } }, { admissionDate: { gte: desde } }],
      },
      select: { admissionDate: true, dismissalDate: true, active: true, employmentStatus: true },
    }),
    // Os afastamentos do DP (S-2230) que tocam os últimos 30 dias (07/12/2026,
    // MIG-1173, etapa 2 do DP único): antes eram os dias perdidos lançados no
    // DP atual. O recorte é pela empresa do evento.
    afastamentosDoDp(tenantId, recorte ? { companyIds: recorte.in } : {}),
    // Os atestados e as faltas do DP (`dp2_ausencias`, 08/12/2026, BUG-1273),
    // abonados ou não: sem eles o absenteísmo contava só o afastamento acima
    // de 15 dias (o S-2230) e caía para perto de zero.
    ausenciasDoDpNaJanela(tenantId, { de: deIso, ate: hojeIso }, recorte?.in),
    // As horas extras da folha do DP (07/12/2026, MIG-1173, etapa 3 do DP
    // único): os lançamentos das rubricas de hora extra (50%, 100% e, desde
    // 08/12/2026, as de percentual fixo da convenção, "HE_75") nas
    // competências mensais da janela — a aprovada em Horas extras vira um
    // deles. Antes eram os lançamentos do DP atual, pelo dia.
    prisma.dp2Evento.findMany({
      where: {
        tenantId,
        rubrica: { OR: [{ papel: { in: ["HE50", "HE100"] } }, { papel: { startsWith: "HE_" } }] },
        competencia: {
          tipo: "MENSAL",
          OR: [{ ano: { gt: Number(meses[0].slice(0, 4)) } }, { ano: Number(meses[0].slice(0, 4)), mes: { gte: Number(meses[0].slice(5, 7)) } }],
          ...(recorte ? { companyId: { in: recorte.in } } : {}),
        },
      },
      select: { quantidade: true, competencia: { select: { ano: true, mes: true } } },
      take: 20000,
    }),
    prisma.vaga.count({ where: { tenantId, status: "ABERTA", ...f.vaga } }),
    prisma.candidatura.findMany({
      where: { tenantId, status: "CONTRATADO", hiredAt: { not: null }, ...f.candidatura },
      select: { createdAt: true, hiredAt: true },
    }),
    // Quem tem contrato no DP, com as férias gravadas: os períodos aquisitivos
    // de cada mês da janela saem daí (`feriasMensais`). Quem saiu antes da
    // janela não muda nenhum mês.
    prisma.dp2Vinculo.findMany({
      where: {
        tenantId,
        ...(recorte ? { companyId: { in: recorte.in } } : {}),
        person: { type: "COLABORADOR", admissionDate: { not: null }, OR: [{ dismissalDate: null }, { dismissalDate: { gte: desde } }] },
      },
      select: {
        person: {
          select: {
            admissionDate: true,
            dismissalDate: true,
            dp2Ferias: { select: { aquisitivoInicio: true, aquisitivoFim: true, diasGozo: true, diasAbono: true, faltas: true, terco: true, tercoAbono: true, createdAt: true } },
          },
        },
      },
      take: 5000,
    }),
    prisma.candidatura.findMany({
      where: { tenantId, createdAt: { gte: inicioDoMes(mesesDoFunil[0]) }, ...f.candidatura },
      select: { stage: true, status: true },
    }),
    // O custo da folha do mês: os proventos calculados na folha mensal do DP
    // (antes, o bruto conferido no DP atual).
    Promise.resolve(veSalario).then((pode) =>
      pode
        ? prisma.dp2Calculo.aggregate({
            where: {
              tenantId,
              competencia: {
                tipo: "MENSAL",
                mes: Number(meses[meses.length - 1].slice(5, 7)),
                ano: Number(meses[meses.length - 1].slice(0, 4)),
                ...(recorte ? { companyId: { in: recorte.in } } : {}),
              },
            },
            _sum: { proventos: true },
          })
        : null
    ),
  ]);

  const quadro = quadroMensal(pessoas, meses);
  const headcount = pessoas.filter(noQuadroHoje).length;
  // Os dias corridos de ausência dentro dos últimos 30 dias: o trecho do
  // afastamento (S-2230) e dos atestados e faltas na janela, sem contar duas
  // vezes o mesmo dia da mesma pessoa (o atestado longo vira S-2230 no 16º dia).
  const diasPerdidos = diasAusentesNaJanela([...ausencias, ...atestadosEFaltas], deIso, hojeIso);

  return {
    meses,
    quadro,
    headcount,
    variacao6m: variacaoDoQuadro(quadro, 6),
    turnover12m: turnover(quadro),
    absenteismo: { pct: absenteismo(diasPerdidos, headcount, diasUteisDosUltimos(agora, DIAS_RECENTES)), diasPerdidos },
    vagasAbertas,
    tempoDeContratacao: tempoMedioDeContratacao(contratadas),
    ferias: feriasMensais(
      ferias.map((v) => ({
        admissao: v.person.admissionDate,
        desligamento: v.person.dismissalDate,
        ferias: v.person.dp2Ferias.map((x) => ({
          aquisitivoInicio: x.aquisitivoInicio.toISOString().slice(0, 10),
          aquisitivoFim: x.aquisitivoFim.toISOString().slice(0, 10),
          diasGozo: x.diasGozo,
          diasAbono: x.diasAbono,
          faltas: x.faltas,
          terco: Number(x.terco),
          tercoAbono: Number(x.tercoAbono),
          gravadaEm: x.createdAt,
        })),
      })),
      meses,
      agora
    ),
    horasExtras: horasExtrasMensais(
      // O meio do mês da competência: o mês em São Paulo não muda pelo fuso.
      horas.map((h) => ({ date: new Date(Date.UTC(h.competencia.ano, h.competencia.mes - 1, 15)), horas: Number(h.quantidade ?? 0) })),
      meses
    ),
    funil: {
      meses: mesesDoFunil,
      etapas: funilDoPeriodo(candidaturas),
      reprovadas: candidaturas.filter((c) => c.status === "REPROVADO").length,
      desistentes: candidaturas.filter((c) => c.status === "DESISTENTE").length,
    },
    custos:
      folha
        ? { folha: Number(folha._sum?.proventos ?? 0) }
        : null,
  };
}

/**
 * As empresas do filtro dos indicadores (06/12/2026, MEL-1142): as que têm
 * colaborador ou vaga — não as ~400 do escritório, que deixariam o seletor
 * cheio de empresa sem número nenhum. Por nome de exibição.
 */
export async function empresasDosIndicadores(tenantId: string): Promise<{ id: string; nome: string }[]> {
  const prisma = getPrisma();
  const [comPessoas, comVagas] = await Promise.all([
    prisma.person.groupBy({ by: ["currentCompanyId"], where: { tenantId, type: "COLABORADOR", currentCompanyId: { not: null } } }),
    prisma.vaga.groupBy({ by: ["companyId"], where: { tenantId } }),
  ]);
  const ids = [...new Set([...comPessoas.map((p) => p.currentCompanyId), ...comVagas.map((v) => v.companyId)])].filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  const empresas = await prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true } });
  return empresas.map((e) => ({ id: e.id, nome: nomeExibicao(e) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// ─── Exportação ────────────────────────────────────────────────────────────

export type IndicadorCard = { label: string; value: string; hint?: string };

function fmtInt(n: number): string {
  return Number(n).toLocaleString("pt-BR");
}

function fmtDecimal(n: number, digits = 1): string {
  return Number(n).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function pct(n: number | null): string {
  return n === null ? "—" : `${fmtDecimal(n, 1)}%`;
}

/**
 * Os números do PDF e do Excel: os quatro da tela e, depois, os que saíram
 * dela (05/11) mas continuam na exportação — quem baixa a planilha não perde
 * nenhuma linha de antes.
 */
export async function getIndicadoresRH(ctx: AuthContext, recorte: RecorteDeEmpresas = null): Promise<IndicadorCard[]> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const f = filtrosDoRecorte(recorte);
  const agora = new Date();
  const recentes = diasAtras(agora, DIAS_RECENTES);
  const ultimos90 = diasAtras(agora, 90);

  const [d, admissoes, demissoes, vagas, candidaturasTotal, contratadas, reprovadas, treinamentos, desempenho] = await Promise.all([
    carregarIndicadoresRH(ctx, { veSalario: false, agora, recorte }),
    prisma.person.count({ where: { tenantId, type: "COLABORADOR", admissionDate: { gte: recentes }, ...f.pessoa } }),
    // Os desligamentos gravados na ficha (desde a etapa 2 do DP único, a rescisão grava a data).
    prisma.person.count({ where: { tenantId, type: "COLABORADOR", dismissalDate: { gte: recentes, lte: agora }, ...f.pessoa } }),
    prisma.vaga.count({ where: { tenantId, ...f.vaga } }),
    prisma.candidatura.count({ where: { tenantId, ...f.candidatura } }),
    prisma.candidatura.count({ where: { tenantId, status: "CONTRATADO", ...f.candidatura } }),
    prisma.candidatura.count({ where: { tenantId, status: "REPROVADO", ...f.candidatura } }),
    prisma.trainingParticipant.count({ where: { tenantId, status: { in: ["REALIZADO", "CONCLUIDO"] }, createdAt: { gte: ultimos90 }, ...f.daPessoa } }),
    prisma.evaluation.aggregate({ where: { tenantId, ...f.daPessoa }, _avg: { averageScore: true } }),
  ]);

  const resolvidas = contratadas + reprovadas;
  const taxa = (n: number) => (resolvidas > 0 ? `${fmtInt(Math.round((n / resolvidas) * 100))}%` : "—");
  const feriasHoje = d.ferias[d.ferias.length - 1];
  const horasDoMes = d.horasExtras[d.horasExtras.length - 1].horas;

  const cards: IndicadorCard[] = [
    { label: "Headcount", value: fmtInt(d.headcount), hint: "Colaboradores ativos" },
    { label: "Variação do headcount (6 meses)", value: d.variacao6m === null ? "—" : `${d.variacao6m > 0 ? "+" : ""}${fmtInt(d.variacao6m)}` },
    { label: "Turnover (12 meses)", value: pct(d.turnover12m), hint: "Desligamentos / headcount médio" },
    // "Afastamentos" (09/12/2026, MEL-1280, X23): o "absenteísmo" do DP é outra conta (faltas e atrasos na folha).
    { label: "Afastamentos (30 dias)", value: pct(d.absenteismo.pct), hint: `${fmtInt(d.absenteismo.diasPerdidos)} dias perdidos` },
    { label: "Vagas abertas", value: fmtInt(d.vagasAbertas) },
    { label: "Tempo médio de contratação", value: d.tempoDeContratacao === null ? "—" : `${fmtInt(d.tempoDeContratacao)} dias` },
    { label: "Admissões (30 dias)", value: fmtInt(admissoes) },
    { label: "Demissões (30 dias)", value: fmtInt(demissoes) },
    { label: "Horas extras (mês atual)", value: `${fmtDecimal(horasDoMes, 1)}h` },
    { label: "Férias vencidas", value: fmtInt(feriasHoje.vencidas) },
    { label: `Férias a vencer (${AVISO_DAS_FERIAS_DIAS} dias)`, value: fmtInt(feriasHoje.aVencer), hint: "Período concessivo acabando" },
    { label: "Candidatos por vaga", value: vagas > 0 ? fmtDecimal(candidaturasTotal / vagas, 1) : "—" },
    { label: "Taxa de aprovação", value: taxa(contratadas) },
    { label: "Taxa de reprovação", value: taxa(reprovadas) },
    { label: "Treinamentos realizados (90 dias)", value: fmtInt(treinamentos) },
    {
      label: "Desempenho médio",
      value: desempenho._avg.averageScore != null ? fmtDecimal(Number(desempenho._avg.averageScore), 2) : "—",
    },
  ];

  // Sem o custo da folha desde 09/12/2026 (MEL-1280, X23): os Indicadores de
  // RH não levam números da folha; eles moram em DP › Indicadores e relatórios.
  return cards;
}
