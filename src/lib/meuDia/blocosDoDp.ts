// Os blocos de ação do DP e do DP 2 no Meu dia (02/12/2026, FUN-948 (2C-2)).
//
// O mesmo desenho de blocosServidor.ts: cada bloco é a lista recortada na
// carteira de quem abre — as empresas em que ela é a responsável pelo serviço
// do setor —, com uma contagem e uma leitura de até `POR_BLOCO_DE_ACAO` linhas.
// O Início conta o escritório inteiro (src/lib/home/dadosDosPaineis.ts); aqui
// é só o que é dela, com o botão para a tela onde se resolve.
//
// Os registros do DP (admissão, férias, exame, desligamento) são da pessoa, não
// da empresa: o recorte é pela empresa atual do colaborador
// (`Person.currentCompanyId`), o mesmo vínculo que a ficha mostra.
//
// As datas de calendário do DP (admissão, início das férias, exame, término do
// contrato) são gravadas como meia-noite UTC do dia digitado (`pickDate`,
// src/lib/forms.ts) e lidas por `formatCalendarDate`, em UTC. Por isso o dia
// delas é `toISOString().slice(0, 10)`, e os intervalos daqui são em dias UTC —
// não no fuso de São Paulo, que puxaria o dia para a véspera.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { setoresDoModulo } from "@/lib/modules";
import { addDaysToKey } from "@/lib/agenda";
import { enderecoDe } from "@/lib/enderecoCurto";
import { ADMISSAO_EM_ANDAMENTO, DESLIGAMENTO_EM_PROCESSO } from "@/lib/dp/contagens";
import { prazoPagamento, statusPrazoPagamento } from "@/lib/rescisaoChecklist";
import { SITUACAO_DO_DESLIGAMENTO } from "@/components/pessoas/rotulosDoDP";
import type { TomDoSelo } from "@/components/ui/Selo";
import {
  CAMPOS_DA_EMPRESA,
  carteira,
  carteiraDoModulo,
  empresaDe,
  POR_BLOCO_DE_ACAO,
  rotuloDoDia,
  SEM_CARTEIRA,
  type DadosDoBlocoDeAcao,
  type LinhaDeAcao,
} from "./blocosComuns";

export type ChaveDoDp = "dp-admissoes" | "dp-ferias" | "dp-exames" | "dp-desligamentos" | "dp2-folha";

/** O dia de calendário gravado em meia-noite UTC: "aaaa-mm-dd". */
const diaDe = (d: Date) => d.toISOString().slice(0, 10);
/** "dd/mm" de um dia "aaaa-mm-dd". */
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** A meia-noite UTC do dia "aaaa-mm-dd" — como o DP grava as datas de calendário. */
const meiaNoiteUtc = (dia: string) => new Date(`${dia}T00:00:00Z`);

/** O exame que ainda não tem ASO conclusivo — o "pendente" de /admissoes e do Início. */
const EXAMES_PENDENTES = ["SOLICITADO", "AGENDADO", "REALIZADO", "ASO_PENDENTE"] as const;
const SITUACAO_DO_EXAME_PENDENTE: Record<(typeof EXAMES_PENDENTES)[number], { texto: string; tom: TomDoSelo }> = {
  SOLICITADO: { texto: "Solicitado", tom: "neutro" },
  AGENDADO: { texto: "Agendado", tom: "neutro" },
  // Feito e sem ASO: é o que se cobra da clínica.
  REALIZADO: { texto: "Aguardando ASO", tom: "atencao" },
  ASO_PENDENTE: { texto: "ASO pendente", tom: "atencao" },
};

/** Os dias da janela de "Férias começando": hoje e os 13 seguintes (duas semanas). */
const DIAS_DAS_FERIAS = 14;

const CARTEIRA_DO_DP = (ctx: AuthContext) => carteiraDoModulo(ctx, "dp_colaboradores", "dp");

// ─── DP ────────────────────────────────────────────────────────────────────

async function admissoesEmAndamento(ctx: AuthContext): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/admissoes", rotulo: "Abrir Admissões" };
  const empresas = await CARTEIRA_DO_DP(ctx);
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // O recorte de /admissoes (ADMISSAO_EM_ANDAMENTO), pelo índice [tenantId, type].
  const where = { tenantId: ctx.tenantId, ...ADMISSAO_EM_ANDAMENTO, currentCompanyId: { in: empresas } };
  const [total, pessoas] = await Promise.all([
    prisma.person.count({ where }),
    prisma.person.findMany({
      where,
      orderBy: [{ admissionDate: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        number: true,
        name: true,
        admissionDate: true,
        currentCompany: CAMPOS_DA_EMPRESA,
        // Só a contagem dos exames sem ASO, para o selo — não a lista.
        _count: { select: { exames: { where: { status: { in: [...EXAMES_PENDENTES] } } } } },
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma admissão em andamento na sua carteira.",
    linhas: pessoas.map((p) => ({
      id: p.id,
      titulo: p.name,
      detalhe: [
        p.currentCompany ? empresaDe(p.currentCompany) : null,
        p.admissionDate ? `admissão ${ddmm(diaDe(p.admissionDate))}/${diaDe(p.admissionDate).slice(0, 4)}` : "sem data de admissão",
      ]
        .filter(Boolean)
        .join(" · "),
      selo: p._count.exames > 0 ? { texto: "Exame pendente", tom: "atencao" as const } : undefined,
      href: enderecoDe("pessoa", p),
      acao: "Abrir",
    })),
  };
}

async function feriasComecando(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/ferias", rotulo: "Abrir Férias" };
  const empresas = await CARTEIRA_DO_DP(ctx);
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // "Começando" é a regra dos Prazos da Agenda (src/lib/prazosDaAgenda.ts):
  // férias aprovadas ou programadas pelo dia de início. A tabela só tem o
  // índice [tenantId, personId]; o filtro de início e o de empresa (pela
  // pessoa) correm dentro do escritório — a mesma leitura da Agenda.
  const where = {
    tenantId: ctx.tenantId,
    status: { in: ["APROVADA" as const, "PROGRAMADA" as const] },
    startDate: { gte: meiaNoiteUtc(hojeKey), lt: meiaNoiteUtc(addDaysToKey(hojeKey, DIAS_DAS_FERIAS)) },
    person: { currentCompanyId: { in: empresas } },
  };
  const [total, ferias] = await Promise.all([
    prisma.vacation.count({ where }),
    prisma.vacation.findMany({
      where,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        startDate: true,
        days: true,
        person: { select: { id: true, number: true, name: true, currentCompany: CAMPOS_DA_EMPRESA } },
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma férias da sua carteira começa nas próximas duas semanas.",
    linhas: ferias.map((f) => {
      const inicio = diaDe(f.startDate!);
      return {
        id: f.id,
        titulo: f.person.name,
        detalhe: [f.person.currentCompany ? empresaDe(f.person.currentCompany) : null, `${f.days} ${f.days === 1 ? "dia" : "dias"}`].filter(Boolean).join(" · "),
        valor: rotuloDoDia(inicio, hojeKey),
        selo: inicio === hojeKey ? { texto: "Começa hoje", tom: "atencao" as const } : undefined,
        href: `${enderecoDe("pessoa", f.person)}/ferias`,
        acao: "Abrir",
      };
    }),
  };
}

async function examesPendentes(ctx: AuthContext): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/admissoes", rotulo: "Abrir Admissões" };
  const empresas = await CARTEIRA_DO_DP(ctx);
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // O "pendente" do Início e de /admissoes: sem ASO conclusivo (apto, inapto
  // ou apto com restrição). Índice [tenantId, personId]; a empresa vem pela pessoa.
  const where = {
    tenantId: ctx.tenantId,
    status: { in: [...EXAMES_PENDENTES] },
    person: { currentCompanyId: { in: empresas } },
  };
  const [total, exames] = await Promise.all([
    prisma.exameAdmissional.count({ where }),
    prisma.exameAdmissional.findMany({
      where,
      // O pedido mais antigo primeiro: é o que está esperando há mais tempo.
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        status: true,
        clinicName: true,
        scheduledAt: true,
        person: { select: { id: true, number: true, name: true, currentCompany: CAMPOS_DA_EMPRESA } },
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhum exame admissional pendente na sua carteira.",
    linhas: exames.map((e) => ({
      id: e.id,
      titulo: e.person.name,
      detalhe: [e.person.currentCompany ? empresaDe(e.person.currentCompany) : null, e.clinicName].filter(Boolean).join(" · ") || "Sem clínica",
      valor: e.scheduledAt ? ddmm(diaDe(e.scheduledAt)) : undefined,
      selo: SITUACAO_DO_EXAME_PENDENTE[e.status as (typeof EXAMES_PENDENTES)[number]],
      href: `${enderecoDe("pessoa", e.person)}/exames`,
      acao: "Abrir",
    })),
  };
}

async function desligamentosEmAndamento(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/desligamentos", rotulo: "Abrir Desligamentos" };
  const empresas = await CARTEIRA_DO_DP(ctx);
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // O recorte de /desligamentos (DESLIGAMENTO_EM_PROCESSO). Índice
  // [tenantId, personId]; a empresa vem pela pessoa. O término mais antigo
  // primeiro — é o prazo de pagamento que vence antes —, sem data por último.
  const where = { tenantId: ctx.tenantId, ...DESLIGAMENTO_EM_PROCESSO, person: { currentCompanyId: { in: empresas } } };
  const [total, desligamentos] = await Promise.all([
    prisma.termination.count({ where }),
    prisma.termination.findMany({
      where,
      orderBy: [{ terminationDate: { sort: "asc", nulls: "last" } }, { requestedAt: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        status: true,
        terminationDate: true,
        person: { select: { id: true, number: true, name: true, currentCompany: CAMPOS_DA_EMPRESA } },
      },
    }),
  ]);
  const hoje = meiaNoiteUtc(hojeKey);
  return {
    total,
    verTodas,
    vazio: "Nenhum desligamento em andamento na sua carteira.",
    linhas: desligamentos.map((t) => {
      // O prazo da CLT (art. 477 §6): 10 dias corridos do término — a mesma
      // conta do cartão "Rescisões fora do prazo" do Início.
      const prazo = t.terminationDate ? statusPrazoPagamento(t.terminationDate, hoje) : null;
      return {
        id: t.id,
        titulo: t.person.name,
        detalhe: [t.person.currentCompany ? empresaDe(t.person.currentCompany) : null, SITUACAO_DO_DESLIGAMENTO[t.status]].filter(Boolean).join(" · "),
        valor: t.terminationDate ? `pagar até ${ddmm(diaDe(prazoPagamento(t.terminationDate)))}` : "sem data de término",
        selo:
          prazo?.status === "VENCIDO"
            ? { texto: "Fora do prazo", tom: "perigo" as const }
            : prazo?.status === "VENCE_HOJE"
              ? { texto: "Prazo hoje", tom: "atencao" as const }
              : undefined,
        href: `${enderecoDe("pessoa", t.person)}/desligamento`,
        acao: "Abrir",
      };
    }),
  };
}

// ─── DP 2 ──────────────────────────────────────────────────────────────────

export type CompetenciaDaFolha = { id: string; companyId: string; situacao: string; empresa: string };
export type EmpresaSemFolha = { companyId: string; empresa: string };

/**
 * As linhas do bloco "Folha do mês": primeiro as folhas abertas e ainda não
 * fechadas (a aberta antes da calculada, que está mais perto do fim), depois as
 * empresas com contrato no DP 2 que nem abriram a folha do mês. Em cada grupo,
 * pela ordem do nome da empresa. `total` conta os dois grupos inteiros.
 */
export function linhasDaFolha(
  competencias: readonly CompetenciaDaFolha[],
  semFolha: readonly EmpresaSemFolha[],
  mes: string,
): { total: number; linhas: LinhaDeAcao[] } {
  const porNome = (a: { empresa: string }, b: { empresa: string }) => a.empresa.localeCompare(b.empresa, "pt-BR");
  const ordemDaSituacao = (s: string) => (s === "ABERTA" ? 0 : 1);
  const abertas = competencias
    .filter((c) => c.situacao !== "FECHADA")
    .sort((a, b) => ordemDaSituacao(a.situacao) - ordemDaSituacao(b.situacao) || porNome(a, b));
  const naoAbertas = [...semFolha].sort(porNome);
  const linhas: LinhaDeAcao[] = [
    ...abertas.map((c) => ({
      id: c.id,
      titulo: c.empresa,
      detalhe: c.situacao === "CALCULADA" ? "Calculada" : "Aberta",
      selo: { texto: "A fechar", tom: "atencao" as const },
      href: `/dp2/competencia/${c.id}`,
      acao: "Abrir",
    })),
    ...naoAbertas.map((e) => ({
      id: `sem-folha-${e.companyId}`,
      titulo: e.empresa,
      detalhe: `Folha de ${mes.slice(5, 7)}/${mes.slice(0, 4)} ainda não aberta`,
      selo: { texto: "Não aberta", tom: "neutro" as const },
      href: `/dp2/competencia?empresa=${e.companyId}`,
      acao: "Abrir folha",
    })),
  ];
  return { total: abertas.length + naoAbertas.length, linhas: linhas.slice(0, POR_BLOCO_DE_ACAO) };
}

async function folhaDoMes(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const mes = hojeKey.slice(0, 7);
  // A tela do módulo do bloco (dp2_competencia): o Painel do DP 2 pede outro módulo.
  const verTodas = { href: "/dp2/competencia", rotulo: "Abrir Competências" };
  // A carteira do DP 2 é a união dos setores do módulo da competência com o
  // "dp": o escritório pode ter cadastrado o serviço da empresa só como DP
  // (o DP 2 é a folha do mesmo setor feita no Connect), e aí a pessoa
  // responsável pelo DP é quem fecha a folha.
  //
  // Desde 07/12/2026 (MIG-1173, etapa 1 do DP único) a tela é do DP, e o
  // "dp2" entra junto: a migration copiou o serviço "dp2" da empresa para o
  // "dp" só onde faltava, e quem era responsável só pelo serviço "dp2" segue
  // com a empresa na carteira até a etapa 5 juntar os serviços.
  const setores = new Set([...((await setoresDoModulo(ctx.tenantId, "dp2_competencia")) ?? ["dp"]), "dp", "dp2"]);
  const empresas = await carteira(ctx.tenantId, ctx.userId, [...setores].sort().join(","));
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  const [ano, m] = [Number(hojeKey.slice(0, 4)), Number(hojeKey.slice(5, 7))];
  const [competencias, comContrato] = await Promise.all([
    // A folha mensal do mês, de cada empresa da carteira — uma por empresa no
    // máximo (único [companyId, ano, mes, tipo]), pelo índice [tenantId, ano, mes].
    // As fechadas vêm junto só para saber que a folha existe.
    prisma.dp2Competencia.findMany({
      where: { tenantId: ctx.tenantId, ano, mes: m, tipo: "MENSAL", companyId: { in: empresas } },
      select: { id: true, companyId: true, situacao: true, company: CAMPOS_DA_EMPRESA },
      take: empresas.length,
    }),
    // As empresas da carteira que têm folha a fazer no DP 2: algum contrato
    // (Dp2Vinculo) de pessoa ativa. O contrato não tem situação própria; vale a
    // regra dos avisos do DP 2 (`avisosDasEmpresas`, pessoa ativa), e o
    // colaborador já desligado também fica de fora. Um GROUP BY pelo índice
    // [tenantId, companyId] — uma linha por empresa, não por contrato.
    prisma.dp2Vinculo.groupBy({
      by: ["companyId"],
      where: { tenantId: ctx.tenantId, companyId: { in: empresas }, person: { active: true, employmentStatus: { not: "DESLIGADO" } } },
    }),
  ]);
  const comFolha = new Set(competencias.map((c) => c.companyId));
  const semFolhaIds = comContrato.map((g) => g.companyId).filter((id) => !comFolha.has(id));
  const nomes = semFolhaIds.length
    ? await prisma.company.findMany({ where: { tenantId: ctx.tenantId, id: { in: semFolhaIds } }, select: { id: true, name: true, displayName: true }, take: semFolhaIds.length })
    : [];
  const { total, linhas } = linhasDaFolha(
    competencias.map((c) => ({ id: c.id, companyId: c.companyId, situacao: c.situacao, empresa: empresaDe(c.company) })),
    nomes.map((c) => ({ companyId: c.id, empresa: empresaDe(c) })),
    mes,
  );
  return { total, linhas, verTodas, vazio: "Nenhuma folha do mês a abrir ou a fechar na sua carteira." };
}

/** As consultas dos blocos de ação do DP e do DP 2, pela chave do bloco. */
export const CONSULTAS_DO_DP: Record<ChaveDoDp, (ctx: AuthContext, hojeKey: string) => Promise<DadosDoBlocoDeAcao>> = {
  "dp-admissoes": (ctx) => admissoesEmAndamento(ctx),
  "dp-ferias": feriasComecando,
  "dp-exames": (ctx) => examesPendentes(ctx),
  "dp-desligamentos": desligamentosEmAndamento,
  "dp2-folha": folhaDoMes,
};
