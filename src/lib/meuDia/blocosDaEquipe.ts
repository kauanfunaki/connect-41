// As consultas dos blocos de pessoas da galeria do Meu dia (07/12/2026, Notion
// 07/12, ponto 5 · A, MEL-1185), no molde de blocosServidor.ts — uma lista
// curta, com contagem e teto, só quando o bloco está ligado:
//
// - Minha equipe hoje (coordenação): quem da equipe está fora hoje (férias,
//   afastamento, folga da escala, atestado e falta abonada lançados no DP) e
//   quem tem atividade atrasada;
// - Carga por pessoa (coordenação): a matriz do Meu time resumida por pessoa;
// - Aniversários e ausências (todos): quem trabalha nos setores da pessoa,
//   nos próximos 7 dias.
//
// A equipe é a do Meu time: os setores que a pessoa coordena (`recorteDaGestao`),
// recortados pelo setor ativo. As atividades são as mesmas da Gestão
// (`itensDaGestao`), lidas uma vez por requisição para os dois blocos. As
// ausências e o nascimento vêm da ficha em Pessoas ligada à conta; as regras
// estão em ./equipe.ts.

import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { isFullAccess } from "@/lib/auth/papeis";
import { somarDias } from "@/lib/datas/calendario";
import { itensDaGestao } from "@/lib/gestao/itens";
import { recorteDaGestao } from "@/lib/gestao/regras";
import { matrizDoTime } from "@/lib/meuDia";
import { afastamentosDoDp } from "@/lib/dp/cicloServidor";
import { ausenciasDoDpDasPessoas } from "@/lib/dp2/ausenciasServidor";
import {
  periodoDaFolgaDaEscala,
  periodoDasFeriasDoDp2,
  periodoDoAfastamento,
} from "@/lib/academia/ausencias";
import { POR_BLOCO_DE_ACAO, rotuloDoDia, type DadosDoBlocoDeAcao } from "./blocosComuns";
import {
  ausenciaDeHoje,
  eventosDaSemana,
  linhaDoEvento,
  linhasDaCarga,
  linhasDaEquipeHoje,
  mesDiaDoNascimento,
  type AusenciaRegistrada,
  type TipoDeAusencia,
} from "./equipe";

export type ChaveDaEquipe = "equipe-hoje" | "carga-por-pessoa" | "aniversarios-ausencias";

/** Os dias que "Aniversários e ausências" olha, hoje incluído. */
const DIAS_DA_SEMANA = 7;
/** Teto de pessoas lidas por bloco — uma equipe de escritório é bem menor. */
const TETO_DE_PESSOAS = 300;

const NO_MEU_TIME = { href: "/tarefas?visao=time", rotulo: "Abrir Meu time" };

/** Os setores do Meu time de quem abre — a mesma conta da página (`tarefas/page.tsx`); `null` sem equipe. */
function setoresDoTime(ctx: AuthContext): "todos" | string[] | null {
  const recorte = recorteDaGestao(ctx);
  if (recorte === null) return null;
  if (recorte === "todos") return ctx.activeSector ? [ctx.activeSector] : "todos";
  return ctx.activeSector && recorte.includes(ctx.activeSector) ? [ctx.activeSector] : recorte;
}

/** As contas ativas dos setores dados (`todos`: o escritório), sem quem abre quando `semEu`. */
const contasDosSetores = cache(async (tenantId: string, setores: string, semEu: string) => {
  const where = {
    tenantId,
    active: true,
    ...(semEu ? { id: { not: semEu } } : {}),
    ...(setores === "todos" ? {} : { sectors: { some: { sectorCode: { in: setores.split(",") } } } }),
  };
  return getPrisma().user.findMany({ where, orderBy: { name: "asc" }, take: TETO_DE_PESSOAS, select: { id: true, name: true } });
});

/** As atividades do time, uma leitura por requisição para "Minha equipe hoje" e "Carga por pessoa". */
const itensDoTime = cache(async (tenantId: string, setores: string) =>
  itensDaGestao(tenantId, setores === "todos" ? "todos" : setores.split(","), new Date()),
);

const chaveDosSetores = (s: "todos" | string[]) => (s === "todos" ? "todos" : [...s].sort().join(","));

const dataDaChave = (dia: string) => new Date(`${dia}T00:00:00Z`);

/**
 * As ausências e o nascimento de cada conta, pela ficha ligada a ela, que
 * tocam `[de, ate]`. Conta sem ficha ligada não entra no mapa.
 */
async function pessoasDasContas(
  tenantId: string,
  userIds: readonly string[],
  de: string,
  ate: string,
): Promise<Map<string, { nascimento: string | null; ausencias: AusenciaRegistrada[] }>> {
  if (userIds.length === 0) return new Map();
  const db = getPrisma();
  const fichas = await db.person.findMany({
    where: { tenantId, linkedUserId: { in: [...userIds] } },
    select: { id: true, linkedUserId: true, birthDate: true },
    take: TETO_DE_PESSOAS,
  });
  if (fichas.length === 0) return new Map();
  const personIds = fichas.map((f) => f.id);
  const inicio = dataDaChave(de);
  const fim = dataDaChave(ate);
  // O que pode tocar a janela: começou até o fim dela e não voltou antes do
  // começo (afastamento sem retorno vale até hoje). As férias do DP duram
  // no máximo uns 30 dias, então basta o começo dos últimos 60. DP único
  // (MIG-1173, etapa 5): férias e afastamentos são os do DP (Dp2Ferias e os
  // S-2230); as tabelas do DP atual caíram. O atestado e a falta abonada vêm
  // de DP › Colaboradores › Atestados e faltas (08/12/2026, decisão do Kauan).
  const [feriasDoDp2, afastamentosDaPessoa, folgas, doDp] = await Promise.all([
    db.dp2Ferias.findMany({
      where: { tenantId, personId: { in: personIds }, inicioGozo: { lte: fim, gte: dataDaChave(somarDias(de, -60)) } },
      select: { personId: true, inicioGozo: true, diasGozo: true },
      take: 500,
    }),
    afastamentosDoDp(tenantId, { personIds }),
    db.scheduleEntry.findMany({
      where: { tenantId, personId: { in: personIds }, dayOff: true, date: { gte: inicio, lte: fim } },
      select: { personId: true, date: true, dayOff: true, status: true },
      take: 2000,
    }),
    ausenciasDoDpDasPessoas(tenantId, personIds, { de, ate }),
  ]);
  const porFicha = new Map<string, AusenciaRegistrada[]>(personIds.map((id) => [id, []]));
  const juntar = (personId: string, tipo: TipoDeAusencia, periodo: AusenciaRegistrada["periodo"] | null) => {
    if (periodo) porFicha.get(personId)?.push({ tipo, periodo });
  };
  for (const f of feriasDoDp2) juntar(f.personId, "ferias", periodoDasFeriasDoDp2(f));
  const afastamentos = afastamentosDaPessoa.filter((a) => a.inicio <= ate && (a.fim === null || a.fim >= de));
  for (const a of afastamentos) juntar(a.personId, "afastamento", periodoDoAfastamento(a, de));
  for (const e of folgas) juntar(e.personId, "folga", periodoDaFolgaDaEscala(e));
  for (const a of doDp) juntar(a.personId, a.tipo === "ATESTADO" ? "atestado" : "falta", { inicio: a.inicio, fim: a.fim });
  return new Map(
    fichas.map((f) => [f.linkedUserId!, { nascimento: f.birthDate ? mesDiaDoNascimento(f.birthDate) : null, ausencias: porFicha.get(f.id) ?? [] }]),
  );
}

async function equipeHoje(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const setores = setoresDoTime(ctx);
  if (setores === null) return { linhas: [], total: 0, verTodas: NO_MEU_TIME, vazio: "Este bloco é de quem coordena uma equipe." };
  const chave = chaveDosSetores(setores);
  const [contas, itens] = await Promise.all([contasDosSetores(ctx.tenantId, chave, ctx.userId), itensDoTime(ctx.tenantId, chave)]);
  const fichas = await pessoasDasContas(ctx.tenantId, contas.map((c) => c.id), hojeKey, hojeKey);
  const ausentes = new Map<string, { tipo: TipoDeAusencia; ate: string }>();
  for (const [userId, f] of fichas) {
    const hoje = ausenciaDeHoje(f.ausencias, hojeKey);
    if (hoje) ausentes.set(userId, hoje);
  }
  const nomes = new Map(contas.map((c) => [c.id, c.name]));
  const { pessoas } = matrizDoTime(itens, new Date(), (id) => nomes.get(id) ?? "");
  const atrasados = new Map(pessoas.map((l) => [l.chave, l.n.atrasados]));
  const linhas = linhasDaEquipeHoje(
    contas.map((c) => ({ id: c.id, nome: c.name })),
    ausentes,
    atrasados,
    hojeKey,
  );
  return {
    total: linhas.length,
    verTodas: NO_MEU_TIME,
    vazio: "A equipe toda por aqui hoje, e nada atrasado.",
    linhas: linhas.slice(0, POR_BLOCO_DE_ACAO),
  };
}

async function cargaPorPessoa(ctx: AuthContext): Promise<DadosDoBlocoDeAcao> {
  const setores = setoresDoTime(ctx);
  if (setores === null) return { linhas: [], total: 0, verTodas: NO_MEU_TIME, vazio: "Este bloco é de quem coordena uma equipe." };
  const chave = chaveDosSetores(setores);
  const [contas, itens] = await Promise.all([contasDosSetores(ctx.tenantId, chave, ""), itensDoTime(ctx.tenantId, chave)]);
  const nomes = new Map(contas.map((c) => [c.id, c.name]));
  // Responsável que não é mais do time (saiu do setor, desativado): o nome
  // vem da leitura de quem falta, para a linha não ficar sem nome.
  const { pessoas } = matrizDoTime(itens, new Date(), (id) => nomes.get(id) ?? "");
  const faltam = pessoas.map((l) => l.chave).filter((id) => !nomes.has(id));
  if (faltam.length) {
    const outros = await getPrisma().user.findMany({ where: { tenantId: ctx.tenantId, id: { in: faltam } }, select: { id: true, name: true } });
    for (const o of outros) nomes.set(o.id, o.name);
  }
  const linhas = linhasDaCarga(pessoas, (id) => nomes.get(id) ?? "—");
  return {
    total: linhas.length,
    verTodas: NO_MEU_TIME,
    vazio: "Ninguém da equipe com atividade em aberto.",
    linhas: linhas.slice(0, POR_BLOCO_DE_ACAO),
  };
}

async function aniversariosEAusencias(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  // Quem trabalha nos setores da pessoa (o setor ativo, quando há); quem vê
  // todos os setores, o escritório.
  const setores = ctx.activeSector ? [ctx.activeSector] : isFullAccess(ctx.role) ? "todos" : ctx.sectors;
  const verTodas = { href: "/agenda", rotulo: "Abrir Agenda" };
  if (setores !== "todos" && setores.length === 0) return { linhas: [], total: 0, verTodas, vazio: "Você ainda não está em nenhum setor." };
  const contas = await contasDosSetores(ctx.tenantId, chaveDosSetores(setores), "");
  const ate = somarDias(hojeKey, DIAS_DA_SEMANA - 1);
  const fichas = await pessoasDasContas(ctx.tenantId, contas.map((c) => c.id), hojeKey, ate);
  const eventos = eventosDaSemana(
    contas.flatMap((c) => {
      const f = fichas.get(c.id);
      return f ? [{ id: c.id, nome: c.name, nascimento: f.nascimento, ausencias: f.ausencias }] : [];
    }),
    hojeKey,
    DIAS_DA_SEMANA,
  );
  return {
    total: eventos.length,
    verTodas,
    vazio: "Nenhum aniversário nem ausência nos próximos 7 dias.",
    linhas: eventos.slice(0, POR_BLOCO_DE_ACAO).map((e) => linhaDoEvento(e, (dia) => rotuloDoDia(dia, hojeKey))),
  };
}

export const CONSULTAS_DA_EQUIPE: Record<ChaveDaEquipe, (ctx: AuthContext, hojeKey: string) => Promise<DadosDoBlocoDeAcao>> = {
  "equipe-hoje": equipeHoje,
  "carga-por-pessoa": (ctx) => cargaPorPessoa(ctx),
  "aniversarios-ausencias": aniversariosEAusencias,
};
