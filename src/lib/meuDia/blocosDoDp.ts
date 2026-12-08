// Os blocos de ação do DP no Meu dia (02/12/2026, FUN-948 (2C-2)).
//
// O mesmo desenho de blocosServidor.ts: cada bloco é a lista recortada na
// carteira de quem abre — as empresas em que ela é a responsável pelo serviço
// do setor —, com uma contagem e uma leitura de até `POR_BLOCO_DE_ACAO` linhas.
// O Início conta o escritório inteiro (src/lib/home/dadosDosPaineis.ts); aqui
// é só o que é dela, com o botão para a tela onde se resolve.
//
// DP único (07/12/2026, MIG-1173, etapa 2): os blocos leem o DP que calcula a
// folha (o antigo DP 2) — as férias gravadas, a rescisão gravada e o ASO
// periódico dos avisos do DP —, e não mais as tabelas do DP atual (férias,
// desligamentos, exames admissionais), que a etapa 5 apaga. As chaves "dp-*"
// ficaram, para não perder o Meu dia de quem já os ligou. A carteira é a do
// serviço DP (e do DP 2, até a etapa 5 juntar os serviços), como na folha.
//
// As datas de calendário do DP (admissão, início das férias, desligamento)
// são gravadas como meia-noite UTC do dia digitado e lidas em UTC. Por isso o
// dia delas é `toISOString().slice(0, 10)`, e os intervalos daqui são em dias
// UTC — não no fuso de São Paulo, que puxaria o dia para a véspera.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { setoresDoModulo } from "@/lib/modules";
import { addDaysToKey } from "@/lib/agenda";
import { enderecoDe } from "@/lib/enderecoCurto";
import { ADMISSAO_EM_ANDAMENTO } from "@/lib/dp/contagens";
import { enderecoNoDp, prazoDaRescisao } from "@/lib/dp/ciclo";
import { avisosDoDp, feriasDoDp, rescisoesEmAndamentoDoDp } from "@/lib/dp/cicloServidor";
import {
  CAMPOS_DA_EMPRESA,
  carteira,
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

/** Os dias da janela de "Férias começando": hoje e os 13 seguintes (duas semanas). */
const DIAS_DAS_FERIAS = 14;

/**
 * A carteira do DP: as empresas em que a pessoa é responsável pelo serviço do
 * setor das telas do DP, do DP ou do DP 2 (a migration da etapa 1 copiou o
 * serviço "dp2" para o "dp" só onde faltava; a etapa 5 junta os dois).
 */
async function carteiraDoDp(ctx: AuthContext, modulo: string): Promise<string[]> {
  const setores = new Set([...((await setoresDoModulo(ctx.tenantId, modulo)) ?? ["dp"]), "dp", "dp2"]);
  return carteira(ctx.tenantId, ctx.userId, [...setores].sort().join(","));
}

// ─── DP ────────────────────────────────────────────────────────────────────

async function admissoesEmAndamento(ctx: AuthContext): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/dp2/colaboradores", rotulo: "Abrir Colaboradores" };
  const empresas = await carteiraDoDp(ctx, "dp2_colaboradores");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // A admissão em andamento é da ficha da pessoa (ADMISSAO_EM_ANDAMENTO),
  // pelo índice [tenantId, type]. O selo diz se o contrato do DP já existe.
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
        dp2Vinculo: { select: { id: true } },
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
      selo: p.dp2Vinculo ? undefined : { texto: "Sem contrato", tom: "atencao" as const },
      href: enderecoDe("pessoa", p),
      acao: "Abrir",
    })),
  };
}

async function feriasComecando(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/dp2/ferias", rotulo: "Abrir Férias" };
  const empresas = await carteiraDoDp(ctx, "dp2_ferias");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  // "Começando" é a regra dos Prazos da Agenda: as férias gravadas pelo dia
  // de início do gozo, pelo índice [tenantId, companyId].
  const inicioGozo = { gte: meiaNoiteUtc(hojeKey), lt: meiaNoiteUtc(addDaysToKey(hojeKey, DIAS_DAS_FERIAS)) };
  const [total, ferias] = await Promise.all([
    getPrisma().dp2Ferias.count({ where: { tenantId: ctx.tenantId, companyId: { in: empresas }, inicioGozo } }),
    feriasDoDp(ctx.tenantId, { companyIds: empresas }, { inicioGozo }, POR_BLOCO_DE_ACAO),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma férias da sua carteira começa nas próximas duas semanas.",
    linhas: ferias.map((f) => {
      const inicio = diaDe(f.inicioGozo);
      return {
        id: f.id,
        titulo: f.person.name,
        detalhe: [f.person.currentCompany ? empresaDe(f.person.currentCompany) : null, `${f.diasGozo} ${f.diasGozo === 1 ? "dia" : "dias"}`].filter(Boolean).join(" · "),
        valor: rotuloDoDia(inicio, hojeKey),
        selo: inicio === hojeKey ? { texto: "Começa hoje", tom: "atencao" as const } : undefined,
        href: enderecoNoDp("ferias", { personId: f.personId, companyId: f.companyId }),
        acao: "Abrir",
      };
    }),
  };
}

async function asoVencendo(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/dp2", rotulo: "Abrir o Painel do DP" };
  const empresas = await carteiraDoDp(ctx, "dp2_painel");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  // O ASO periódico dos avisos do DP (o último S-2220 da pessoa, NR-7): o
  // vencido primeiro, depois o que vence antes.
  const avisos = (await avisosDoDp(ctx.tenantId, hojeKey, empresas))
    .filter((a) => a.tipo === "ASO_PERIODICO")
    .sort((a, b) => Number(b.vencido) - Number(a.vencido) || a.data.localeCompare(b.data));
  const nomes = new Map(
    (await getPrisma().company.findMany({ where: { tenantId: ctx.tenantId, id: { in: [...new Set(avisos.map((a) => a.companyId))] } }, select: { id: true, name: true, displayName: true } })).map((c) => [
      c.id,
      empresaDe(c),
    ])
  );
  return {
    total: avisos.length,
    verTodas,
    vazio: "Nenhum ASO periódico vencendo na sua carteira.",
    linhas: avisos.slice(0, POR_BLOCO_DE_ACAO).map((a) => ({
      id: `${a.personId}-${a.data}`,
      titulo: a.nome,
      detalhe: nomes.get(a.companyId) ?? "",
      valor: ddmm(a.data),
      selo: a.vencido ? { texto: "Vencido", tom: "perigo" as const } : { texto: "Vence", tom: "atencao" as const },
      href: `/dp2/esocial?empresa=${a.companyId}`,
      acao: "Abrir",
    })),
  };
}

async function rescisoesAPagar(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/dp2/rescisoes", rotulo: "Abrir Rescisões" };
  const empresas = await carteiraDoDp(ctx, "dp2_rescisoes");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  // As rescisões gravadas sem a data do pagamento, o prazo que vence antes
  // primeiro (CLT, art. 477 §6º: 10 dias corridos do término).
  const hoje = meiaNoiteUtc(hojeKey);
  const rescisoes = await rescisoesEmAndamentoDoDp(ctx.tenantId, { companyIds: empresas }, hoje);
  return {
    total: rescisoes.length,
    verTodas,
    vazio: "Nenhuma rescisão a pagar na sua carteira.",
    linhas: rescisoes.slice(0, POR_BLOCO_DE_ACAO).map((r) => {
      const prazo = prazoDaRescisao(r.desligamento, r.dataPagamento, hoje);
      return {
        id: r.id,
        titulo: r.person.name,
        detalhe: [r.person.currentCompany ? empresaDe(r.person.currentCompany) : null, `desligamento ${ddmm(diaDe(r.desligamento))}`].filter(Boolean).join(" · "),
        valor: `pagar até ${ddmm(diaDe(prazo.ate))}`,
        selo:
          prazo.status === "VENCIDO"
            ? { texto: "Fora do prazo", tom: "perigo" as const }
            : prazo.status === "VENCE_HOJE"
              ? { texto: "Prazo hoje", tom: "atencao" as const }
              : undefined,
        href: enderecoNoDp("rescisao", { personId: r.personId, companyId: r.companyId }),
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
  "dp-exames": asoVencendo,
  "dp-desligamentos": rescisoesAPagar,
  "dp2-folha": folhaDoMes,
};
