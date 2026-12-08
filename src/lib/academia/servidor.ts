// O banco da Academia (10/11/2026, pedido do Kauan): portão das telas, as
// rodadas (sessão com nonce e validade, servida e corrigida aqui), o ranking
// do mês, o resumo da pessoa e a administração. A regra mora nos arquivos
// puros ao lado; aqui só se lê, confere e grava.
//
// Produção é grande e o MySQL é lento: toda leitura de ranking é de UM mês e
// de UM teste, pelo índice (tenantId, teste, mes, valendo, nivel), com teto de
// linhas. Uma tentativa valendo por dia, por nível e por teste — então um mês
// tem no máximo ~93 linhas por pessoa e teste.

import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { logAudit } from "@/lib/audit";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import {
  MODULO_ACADEMIA, NIVEIS, QUESTOES_POR_RODADA, ROTULO_DO_NIVEL, ROTULO_DO_TESTE, TESTES, TESTE_DO_DESAFIO, VALIDADE_DA_SESSAO_MS,
  VALIDADE_DO_DESAFIO_MS, diaDoInstante, diaValendoDaSessao, ehNivel, mesDoInstante, motivoSemTeste, ordemDoBanco, podeAdministrarAcademia, podeExcluirDoBanco,
  podeFazerTeste, setorDoResultado, tentativaDeHoje, type Nivel, type Teste,
} from "./regras";
import { avaliarDigitacao } from "./digitacao";
import { gerarTextoDeNumeros } from "./numeros";
import { avaliarLogica, embaralhar, lerAlternativas, questaoSchema } from "./logica";
import { atalhoPorId, avaliarAtalhos, sortearPedidos } from "./atalhos";
import { ehDiaDeTrabalho, indiceDoDesafio, quadroDaSequencia, sequenciaDeDias, type SemanaDoQuadro, type Sequencia } from "./sequencia";
import { usoPorId, type AtivosPorNivel, type Banco, type LinhaDoUso } from "./saude";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { ausenciasDosRegistros } from "./ausencias";
import { afastamentosDoDp } from "@/lib/dp/cicloServidor";
import { ausenciasDoDpDasPessoas } from "@/lib/dp2/ausenciasServidor";
import { metaDaPessoa } from "./metaServidor";
import {
  melhorDoMes, montarMediaDosTestes, montarRanking, numeroEmTexto, posicaoDe, recorteDoRanking, semQuemSaiu,
  type LinhaDoResultado, type PosicaoNoRanking,
} from "./ranking";
import { faltaParaOProximo, janelaDoGrafico, mesesDaJanela, serieDoGrafico } from "./colocacao";
import { erroDoPremio, premioSemNada, premiosQueAparecem } from "./premio";
import type {
  ColocacaoNoMes, DesafioDeHoje, GraficoDoMes, LinhaDaTela, MediaNaTela, PremiosDoMesNaAdministracao, QuestaoNaTela, RankingNaTela, ResultadoDoEnvio,
  ResumoDaAcademia, ResumoDoTeste, RodadaServida, TextoNaTela,
} from "./tipos";

type Quem = Pick<AuthContext, "userId" | "tenantId" | "homeTenantId" | "role" | "sectors" | "subscriptionReadOnly" | "activeSector">;

// ─── Portão ──────────────────────────────────────────────────────────────────

/**
 * A Academia é de toda a equipe do escritório (não do portal do cliente), com
 * o módulo ligado. Somente leitura vê, mas não faz teste (`podeFazerTeste`).
 */
export async function abrirAcademia(): Promise<{ ctx: AuthContext; podeAdministrar: boolean; podeFazer: boolean }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ACADEMIA))) notFound();
  return { ctx, podeAdministrar: podeAdministrarAcademia(ctx), podeFazer: podeFazerTeste(ctx) };
}

async function ligada(ctx: Pick<Quem, "tenantId" | "userId">): Promise<boolean> {
  return Boolean(ctx.tenantId && ctx.userId) && isModuleEnabled(ctx.tenantId, MODULO_ACADEMIA);
}

// ─── Ranking ─────────────────────────────────────────────────────────────────

/** Teto de segurança da leitura de um mês (bem acima do possível com uma tentativa por dia). */
const TETO_DE_LINHAS = 20_000;

type Filtro = { teste: Teste; mes: string; nivel: Nivel | null; setor: string | null };

/**
 * As linhas de um mês, lidas uma vez por requisição (Ajustes Gerais 7A,
 * MEL-970): a página do ranking monta o recorte da tabela, a colocação da
 * pessoa nos quatro testes, a média e o certificado com as mesmas leituras.
 */
const linhasDoMesNaRequisicao = cache((tenantId: string, teste: Teste, mes: string, nivel: Nivel | null, setor: string | null) =>
  lerLinhasDoMes(tenantId, { teste, mes, nivel, setor }),
);
const linhasDoMes = (tenantId: string, f: Filtro) => linhasDoMesNaRequisicao(tenantId, f.teste, f.mes, f.nivel, f.setor);

async function lerLinhasDoMes(tenantId: string, f: Filtro): Promise<LinhaDoResultado[]> {
  const linhas = await getPrisma().academiaResultado.findMany({
    where: {
      tenantId, teste: f.teste, mes: f.mes, valendo: true,
      ...(f.nivel ? { nivel: f.nivel } : {}),
      ...(f.setor ? { sectorCode: f.setor } : {}),
      // Quem saiu da equipe sai do ranking (o histórico fica, sem aparecer).
      user: { active: true },
    },
    select: { userId: true, nivel: true, sectorCode: true, ppm: true, acertos: true, total: true, precisao: true, duracaoMs: true },
    take: TETO_DE_LINHAS,
  });
  return linhas.flatMap((l) => (ehNivel(l.nivel) ? [{ ...l, nivel: l.nivel, precisao: Number(l.precisao) }] : []));
}

/** Quem desligou "Aparecer no ranking" neste escritório (lista curta). */
export async function foraDoRanking(tenantId: string): Promise<Set<string>> {
  const prefs = await getPrisma().academiaPreferencia.findMany({ where: { tenantId, aparecerNoRanking: false }, select: { userId: true } });
  return new Set(prefs.map((p) => p.userId));
}

export async function apareceNoRanking(ctx: Pick<Quem, "userId">): Promise<boolean> {
  const p = await getPrisma().academiaPreferencia.findUnique({ where: { userId: ctx.userId }, select: { aparecerNoRanking: true } });
  return p?.aparecerNoRanking ?? true;
}

/** Os rótulos dos setores, uma leitura por requisição (o Início monta seis recortes). */
export const rotulosDosSetores = cache(async (tenantId: string) => (await getSectorMaps(tenantId)).labels);

/** Nome, foto e o rótulo do setor só das linhas que vão para a tela. */
export async function comNomes<T extends { userId: string; sectorCode: string | null }>(
  tenantId: string,
  posicoes: T[],
  userId: string | null,
): Promise<(T & { nome: string; fotoUrl: string | null; setor: string | null; eu: boolean })[]> {
  if (posicoes.length === 0) return [];
  const [pessoas, labels] = await Promise.all([
    getPrisma().user.findMany({ where: { tenantId, id: { in: posicoes.map((p) => p.userId) } }, select: { id: true, name: true, photoUrl: true } }),
    rotulosDosSetores(tenantId),
  ]);
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  return posicoes.map((p) => ({
    ...p,
    nome: porId.get(p.userId)?.name ?? "—",
    fotoUrl: porId.get(p.userId)?.photoUrl ?? null,
    setor: p.sectorCode ? sectorLabel(labels, p.sectorCode) : null,
    eu: p.userId === userId,
  }));
}

/** O ranking de um mês e de um teste, sem quem saiu. Para a tela, a API e o certificado. */
export async function rankingDoMes(tenantId: string, f: Filtro): Promise<{ ranking: PosicaoNoRanking[]; linhas: LinhaDoResultado[] }> {
  const [linhas, fora] = await Promise.all([linhasDoMes(tenantId, f), foraDoRanking(tenantId)]);
  return { ranking: montarRanking(f.teste, semQuemSaiu(linhas, fora), f.nivel), linhas };
}

/** A tabela do ranking: o top `n` e a linha de quem olha (nunca o fim da lista). */
export async function rankingParaTela(ctx: Pick<Quem, "tenantId" | "userId">, f: Filtro, n = 10): Promise<RankingNaTela> {
  const [{ ranking, linhas }, aparece] = await Promise.all([rankingDoMes(ctx.tenantId, f), apareceNoRanking(ctx)]);
  const minhas = linhas.filter((l) => l.userId === ctx.userId);
  const meusNumeros = minhas.length ? montarRanking(f.teste, minhas, f.nivel)[0] ?? null : null;
  if (!aparece) {
    return { ...f, foraDoRanking: true, topo: [], eu: null, participantes: ranking.length, meusNumeros, proximo: null };
  }
  const corte = recorteDoRanking(ranking, ctx.userId, n);
  const [topo, eu] = await Promise.all([comNomes(ctx.tenantId, corte.topo, ctx.userId), comNomes(ctx.tenantId, corte.eu ? [corte.eu] : [], ctx.userId)]);
  return { ...f, foraDoRanking: false, topo, eu: eu[0] ?? null, participantes: corte.participantes, meusNumeros, proximo: faltaParaOProximo(ranking, ctx.userId) };
}

/**
 * A "Média de todos os testes" (melhoria-823, 25/11/2026): o ranking geral de
 * cada teste no mês (todos os níveis e setores), juntado por
 * `montarMediaDosTestes`. Quatro leituras de um mês, como o Início já faz.
 */
export async function mediaParaTela(ctx: Pick<Quem, "tenantId" | "userId">, mes: string, n = 10): Promise<MediaNaTela> {
  const [porTeste, fora, aparece] = await Promise.all([
    Promise.all(TESTES.map((teste) => linhasDoMes(ctx.tenantId, { teste, mes, nivel: null, setor: null }))),
    foraDoRanking(ctx.tenantId),
    apareceNoRanking(ctx),
  ]);
  const media = (deFora: ReadonlySet<string>) =>
    montarMediaDosTestes(Object.fromEntries(TESTES.map((teste, i) => [teste, montarRanking(teste, semQuemSaiu(porTeste[i], deFora), null)])));
  const ranking = media(fora);
  const testesNoMes = ranking[0]?.testesNoMes ?? 0;
  if (!aparece) {
    // Quem saiu vê os próprios números: entra na conta só para isso (e, se for
    // o melhor de algum teste, é o líder dessa conta, que só ele vê).
    const comigo = new Set(fora);
    comigo.delete(ctx.userId);
    const meusNumeros = posicaoDe(media(comigo), ctx.userId);
    return { mes, foraDoRanking: true, topo: [], eu: null, participantes: ranking.length, meusNumeros, testesNoMes, proximo: null };
  }
  const corte = recorteDoRanking(ranking, ctx.userId, n);
  const [topo, eu] = await Promise.all([comNomes(ctx.tenantId, corte.topo, ctx.userId), comNomes(ctx.tenantId, corte.eu ? [corte.eu] : [], ctx.userId)]);
  return {
    mes, foraDoRanking: false, topo, eu: eu[0] ?? null, participantes: corte.participantes, meusNumeros: posicaoDe(ranking, ctx.userId), testesNoMes,
    proximo: faltaParaOProximo(ranking.map((p) => ({ ...p, pontos: p.media })), ctx.userId),
  };
}

// ─── A coluna "Eu" do ranking (Ajustes Gerais 7A, MEL-970) ───────────────────

/**
 * A colocação de quem olha em cada teste e na média, no ranking geral do mês
 * (todos os níveis e setores). Quem está fora do ranking vê o próprio número,
 * sem posição. As leituras são as do ranking (uma por teste, na requisição).
 */
export async function colocacaoNoMes(ctx: Pick<Quem, "tenantId" | "userId">, mes: string): Promise<ColocacaoNoMes> {
  const [porTeste, fora, aparece] = await Promise.all([
    Promise.all(TESTES.map((teste) => linhasDoMes(ctx.tenantId, { teste, mes, nivel: null, setor: null }))),
    foraDoRanking(ctx.tenantId),
    apareceNoRanking(ctx),
  ]);
  const rankings = TESTES.map((teste, i) => montarRanking(teste, semQuemSaiu(porTeste[i], fora), null));
  const testes = {} as ColocacaoNoMes["testes"];
  for (const [i, teste] of TESTES.entries()) {
    const minha = aparece ? posicaoDe(rankings[i], ctx.userId) : montarRanking(teste, porTeste[i].filter((l) => l.userId === ctx.userId), null)[0] ?? null;
    testes[teste] = {
      posicao: aparece ? minha?.posicao ?? null : null,
      participantes: rankings[i].length,
      numero: minha ? numeroEmTexto(teste, minha) : null,
    };
  }
  const media = aparece ? posicaoDe(montarMediaDosTestes(Object.fromEntries(TESTES.map((t, i) => [t, rankings[i]]))), ctx.userId) : null;
  return { aparece, testes, media: media && { posicao: media.posicao, media: media.media } };
}

/** Teto da leitura do gráfico: uma tentativa valendo por dia e nível, em 30 dias, sobra. */
const TETO_DO_GRAFICO = 500;

/**
 * A evolução de quem olha nos 30 dias do gráfico, num teste: os resultados
 * valendo dela pelo índice (userId, teste, mes), nos um ou dois meses que a
 * janela toca. O dia vem do campo `dia`; nos resultados de antes da Fase 2,
 * do instante em que foram gravados.
 */
export async function graficoDoMes(ctx: Pick<Quem, "tenantId" | "userId">, teste: Teste, mes: string, nivel: Nivel | null, agora: Date = new Date()): Promise<GraficoDoMes> {
  const janela = janelaDoGrafico(mes, diaDoInstante(agora));
  const linhas = await getPrisma().academiaResultado.findMany({
    where: { userId: ctx.userId, tenantId: ctx.tenantId, teste, mes: { in: mesesDaJanela(janela) }, valendo: true, ...(nivel ? { nivel } : {}) },
    select: { nivel: true, sectorCode: true, ppm: true, acertos: true, total: true, precisao: true, duracaoMs: true, dia: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: TETO_DO_GRAFICO,
  });
  const doDia = linhas.flatMap((l) =>
    ehNivel(l.nivel)
      ? [{ ...l, userId: ctx.userId, nivel: l.nivel, precisao: Number(l.precisao), dia: l.dia ?? diaDoInstante(l.createdAt) }]
      : [],
  );
  return { ...janela, ...serieDoGrafico(teste, nivel, doDia, janela) };
}

// ─── O resumo da pessoa (Início e o painel do topo) ──────────────────────────

/** Os níveis com a tentativa valendo de hoje já usada, por teste. Só a enviada conta: a cancelada volta (melhoria-886). */
async function usadosHoje(ctx: Pick<Quem, "userId">, agora: Date): Promise<Record<Teste, Nivel[]>> {
  const sessoes = await getPrisma().academiaSessao.findMany({
    where: { userId: ctx.userId, diaValendo: diaDoInstante(agora), submittedAt: { not: null } },
    select: { teste: true, nivel: true },
  });
  const r: Record<Teste, Nivel[]> = { digitacao: [], numeros: [], logica: [], atalhos: [] };
  for (const s of sessoes) if ((TESTES as readonly string[]).includes(s.teste) && ehNivel(s.nivel)) r[s.teste as Teste].push(s.nivel);
  return r;
}

/** Há textos e questões ativos em cada nível? (Números são gerados: sempre.) */
async function disponibilidade(tenantId: string): Promise<ResumoDaAcademia["disponivel"]> {
  const db = getPrisma();
  const [textos, questoes] = await Promise.all([
    db.academiaTexto.groupBy({ by: ["nivel"], where: { tenantId, ativo: true }, _count: { _all: true } }),
    db.academiaQuestao.groupBy({ by: ["nivel"], where: { tenantId, ativo: true }, _count: { _all: true } }),
  ]);
  const tem = (grupos: { nivel: string; _count: { _all: number } }[]) =>
    Object.fromEntries(NIVEIS.map((n) => [n, grupos.some((g) => g.nivel === n && g._count._all > 0)])) as Record<Nivel, boolean>;
  const sempre = { facil: true, medio: true, dificil: true };
  // Atalhos (Fase 2): o banco é do código, então sempre há o que servir.
  return { digitacao: tem(textos), numeros: sempre, logica: tem(questoes), atalhos: sempre };
}

/** Para a tela de um teste: os níveis já usados hoje e onde há o que servir — sem ler ranking. */
export async function estadoDoTeste(ctx: Pick<Quem, "tenantId" | "userId">, teste: Teste): Promise<{ usadosHoje: Nivel[]; disponivel: Record<Nivel, boolean> }> {
  const [usados, disponivel] = await Promise.all([usadosHoje(ctx, new Date()), disponibilidade(ctx.tenantId)]);
  return { usadosHoje: usados[teste], disponivel: disponivel[teste] };
}

/**
 * Os prêmios do mês: o do pódio (top 3 de cada teste) e o da maior evolução
 * (Fase 2). Texto vazio vira nulo; desligado também (06/12/2026, MEL-1143).
 */
export async function premiosDoMes(tenantId: string, mes: string): Promise<{ podio: string | null; evolucao: string | null }> {
  const p = await getPrisma().academiaPremio.findUnique({
    where: { tenantId_mes: { tenantId, mes } },
    select: { texto: true, textoEvolucao: true, podioLigado: true, evolucaoLigada: true },
  });
  return premiosQueAparecem(p);
}

export async function premioDoMes(tenantId: string, mes: string): Promise<string | null> {
  return (await premiosDoMes(tenantId, mes)).podio;
}

// ─── Desafio do dia e sequência (Fase 2) ─────────────────────────────────────

/**
 * Os dias com o desafio feito (a pessoa faz no máximo um por dia). Memorizado
 * por requisição: o Início lê a sequência e o quadro dela.
 */
const diasDoDesafio = cache(async (userId: string): Promise<string[]> => {
  const linhas = await getPrisma().academiaResultado.findMany({
    where: { userId, teste: TESTE_DO_DESAFIO, dia: { not: null } },
    select: { dia: true },
    orderBy: { dia: "desc" },
    take: 2000,
  });
  return linhas.flatMap((l) => (l.dia ? [l.dia] : []));
});

/**
 * Os feriados do escritório (os nacionais e os de /admin/feriados), que não
 * contam nem quebram a sequência (7B, decisão 15). Memorizado por requisição.
 */
export const feriadosDaSequencia = cache((tenantId: string) => feriadosDoEscritorio(tenantId));

/**
 * Os dias em que a pessoa estava ausente — férias e afastamento do DP, folga
 * da escala (Notion 07/12, ponto 15, FUN-1192; ver ./ausencias.ts) —,
 * pela ficha em Pessoas ligada à conta. Sem ficha ligada, nenhum. Memorizado
 * por requisição; erro de leitura não derruba a sequência.
 *
 * Lido a cada requisição, nada gravado (19.12): o registro lançado depois do
 * dia — atestado, falta abonada, folga marcada na escala — vale na próxima
 * leitura, sem recálculo no ponto em que o DP grava. Os mais recentes primeiro
 * (pela data do período), para o teto de linhas nunca cortar um lançamento
 * retroativo da semana em favor de um registro antigo.
 */
export const ausenciasDaSequencia = cache(async (tenantId: string, userId: string, hoje: string): Promise<Set<string>> => {
  try {
    const db = getPrisma();
    const pessoa = await db.person.findFirst({ where: { tenantId, linkedUserId: userId }, select: { id: true } });
    if (!pessoa) return new Set();
    const where = { tenantId, personId: pessoa.id };
    // DP único (MIG-1173, etapa 5): as férias e os afastamentos são os do DP
    // (Dp2Ferias e os S-2230); as tabelas do DP atual caíram. Os atestados e as
    // faltas abonadas vêm de DP › Colaboradores › Atestados e faltas (08/12/2026).
    const [feriasDoDp2, afastamentos, folgas, atestadosEFaltasAbonadas] = await Promise.all([
      db.dp2Ferias.findMany({ where, select: { inicioGozo: true, diasGozo: true }, orderBy: { inicioGozo: "desc" }, take: 200 }),
      afastamentosDoDp(tenantId, { personIds: [pessoa.id] }),
      db.scheduleEntry.findMany({ where: { ...where, dayOff: true }, select: { date: true, dayOff: true, status: true }, orderBy: { date: "desc" }, take: 1000 }),
      ausenciasDoDpDasPessoas(tenantId, [pessoa.id]),
    ]);
    return ausenciasDosRegistros({ feriasDoDp2, afastamentos, folgas, atestadosEFaltasAbonadas }, hoje);
  } catch (err) {
    console.error("[academia] ausências da pessoa", err);
    return new Set();
  }
});

/**
 * A sequência de dias de trabalho de quem olha. Barata: uma leitura pelo
 * índice (userId, teste, dia), os feriados do escritório (pelo tenantId) e as
 * ausências da pessoa (pela ficha ligada à conta).
 */
export async function sequenciaDaPessoa(ctx: Pick<Quem, "tenantId" | "userId">, agora: Date = new Date()): Promise<Sequencia> {
  const hoje = diaDoInstante(agora);
  const [feitos, feriados, ausencias] = await Promise.all([
    diasDoDesafio(ctx.userId),
    feriadosDaSequencia(ctx.tenantId),
    ausenciasDaSequencia(ctx.tenantId, ctx.userId, hoje),
  ]);
  return sequenciaDeDias(feitos, hoje, feriados, ausencias);
}

/**
 * O quadro das últimas semanas da sequência, no Início (7B), e se hoje é dia
 * de trabalho (no fim de semana e no feriado, o desafio não conta).
 */
export async function quadroDaSequenciaDaPessoa(
  ctx: Pick<Quem, "tenantId" | "userId">,
  agora: Date = new Date(),
): Promise<{ semanas: SemanaDoQuadro[]; hojeConta: boolean }> {
  const hoje = diaDoInstante(agora);
  const [feitos, feriados, ausencias] = await Promise.all([
    diasDoDesafio(ctx.userId),
    feriadosDaSequencia(ctx.tenantId),
    ausenciasDaSequencia(ctx.tenantId, ctx.userId, hoje),
  ]);
  return { semanas: quadroDaSequencia(feitos, hoje, feriados, undefined, ausencias), hojeConta: ehDiaDeTrabalho(hoje, feriados) };
}

/** O texto do desafio do dia: o mesmo para todo o escritório (`indiceDoDesafio`). */
async function textoDoDesafio(tenantId: string, dia: string): Promise<{ id: string; nivel: string; conteudo: string } | null> {
  const db = getPrisma();
  const where = { tenantId, ativo: true };
  const quantos = await db.academiaTexto.count({ where });
  if (quantos === 0) return null;
  return db.academiaTexto.findFirst({ where, orderBy: { id: "asc" }, skip: indiceDoDesafio(dia, quantos), select: { id: true, nivel: true, conteudo: true } });
}

export async function desafioDeHoje(ctx: Pick<Quem, "tenantId" | "userId">, agora: Date = new Date()): Promise<DesafioDeHoje> {
  const dia = diaDoInstante(agora);
  const db = getPrisma();
  const [quantos, hoje, sessao, sequencia] = await Promise.all([
    db.academiaTexto.count({ where: { tenantId: ctx.tenantId, ativo: true } }),
    db.academiaResultado.findFirst({ where: { userId: ctx.userId, teste: TESTE_DO_DESAFIO, dia }, select: { ppm: true, precisao: true } }),
    db.academiaSessao.findFirst({ where: { userId: ctx.userId, teste: TESTE_DO_DESAFIO, diaValendo: dia }, select: { id: true } }),
    sequenciaDaPessoa(ctx, agora),
  ]);
  return {
    disponivel: quantos > 0,
    feitoHoje: Boolean(hoje),
    usadoHoje: Boolean(sessao),
    resultado: hoje ? { ppm: hoje.ppm ?? 0, precisao: Number(hoje.precisao) } : null,
    sequencia,
  };
}

/**
 * Começa o desafio do dia: uma vez por dia, valendo, com o texto do dia. Como
 * no teste valendo, começar conta — a sessão grava o dia, e a chave única
 * (userId, teste, nivel, diaValendo) deixa entrar uma só.
 */
export async function comecarDesafio(ctx: Quem): Promise<RodadaServida | { erro: string }> {
  if (!(await ligada(ctx))) return { erro: "A Academia não está disponível." };
  if (!podeFazerTeste(ctx)) return { erro: motivoSemTeste(ctx) };
  const db = getPrisma();
  const agora = new Date();
  const dia = diaDoInstante(agora);
  const usada = await db.academiaSessao.findFirst({ where: { userId: ctx.userId, teste: TESTE_DO_DESAFIO, diaValendo: dia }, select: { id: true } });
  if (usada) return { erro: "Você já fez o desafio de hoje. Amanhã tem outro!" };
  const escolhido = await textoDoDesafio(ctx.tenantId, dia);
  if (!escolhido || !ehNivel(escolhido.nivel)) return { erro: "Ainda não há textos de digitação para o desafio. Peça a quem administra a Academia para cadastrar." };
  const texto = escolhido.conteudo.replace(/\r\n/g, "\n").trim();
  const nonce = randomBytes(16).toString("hex");
  const expiraEm = new Date(agora.getTime() + VALIDADE_DO_DESAFIO_MS);
  try {
    const sessao = await db.academiaSessao.create({
      data: {
        tenantId: ctx.tenantId, userId: ctx.userId, teste: TESTE_DO_DESAFIO, nivel: escolhido.nivel, valendo: true, diaValendo: dia, nonce,
        payload: { tipo: "texto", texto, textoId: escolhido.id }, startedAt: agora, expiresAt: expiraEm,
      },
      select: { id: true },
    });
    return { teste: "digitacao", desafio: true, sessaoId: sessao.id, nonce, nivel: escolhido.nivel, valendo: true, texto, expiraEm: expiraEm.toISOString() };
  } catch (e) {
    if (isPrismaUniqueError(e)) return { erro: "Você já fez o desafio de hoje. Amanhã tem outro!" };
    throw e;
  }
}

/**
 * O resumo do mês da pessoa: o melhor de cada teste, a posição no ranking
 * geral de cada um, a tentativa de hoje por nível e o prêmio. `topo` > 0 traz
 * também o começo de cada ranking (o Início mostra 5).
 */
export async function resumoDaAcademia(ctx: Pick<Quem, "tenantId" | "userId">, opcoes: { topo?: number; agora?: Date } = {}): Promise<ResumoDaAcademia> {
  const agora = opcoes.agora ?? new Date();
  const mes = mesDoInstante(agora);
  const [porTeste, aparece, usados, premios, disponivel, desafio, meta] = await Promise.all([
    Promise.all(TESTES.map((teste) => rankingDoMes(ctx.tenantId, { teste, mes, nivel: null, setor: null }))),
    apareceNoRanking(ctx),
    usadosHoje(ctx, agora),
    premiosDoMes(ctx.tenantId, mes),
    disponibilidade(ctx.tenantId),
    desafioDeHoje(ctx, agora),
    metaDaPessoa(ctx, agora),
  ]);

  const testes = {} as Record<Teste, ResumoDoTeste>;
  let melhorPosicao: ResumoDaAcademia["melhorPosicao"] = null;
  for (const [i, teste] of TESTES.entries()) {
    const { ranking, linhas } = porTeste[i];
    const melhor = melhorDoMes(teste, linhas.filter((l) => l.userId === ctx.userId));
    const minha = aparece ? posicaoDe(ranking, ctx.userId) : null;
    let topo: LinhaDaTela[] = [];
    let eu: LinhaDaTela | null = null;
    if (aparece && opcoes.topo) {
      const corte = recorteDoRanking(ranking, ctx.userId, opcoes.topo);
      const [doTopo, minhaLinha] = await Promise.all([comNomes(ctx.tenantId, corte.topo, ctx.userId), comNomes(ctx.tenantId, corte.eu ? [corte.eu] : [], ctx.userId)]);
      topo = doTopo;
      eu = minhaLinha[0] ?? null;
    }
    testes[teste] = {
      teste,
      melhor: melhor && { nivel: melhor.nivel, ppm: melhor.ppm, acertos: melhor.acertos, total: melhor.total, precisao: melhor.precisao },
      posicao: minha?.posicao ?? null,
      participantes: ranking.length,
      usadosHoje: usados[teste],
      topo,
      eu,
    };
    if (minha && (!melhorPosicao || minha.posicao < melhorPosicao.posicao)) melhorPosicao = { teste, posicao: minha.posicao, participantes: ranking.length };
  }
  return { mes, aparece, premio: premios.podio, premioDaEvolucao: premios.evolucao, testes, melhorPosicao, disponivel, desafio, meta };
}

// ─── Rodadas ─────────────────────────────────────────────────────────────────

const comecarSchema = z.object({ teste: z.enum(TESTES), nivel: z.enum(NIVEIS), valendo: z.boolean() });

type Payload =
  | { tipo: "texto"; texto: string; textoId?: string; semente?: number }
  | { tipo: "questoes"; questoes: { id: string; correta: number }[] }
  // Atalhos (Fase 2): os ids dos pedidos, na ordem servida. As teclas certas
  // ficam no código (`BANCO_DE_ATALHOS`), e não na tela.
  | { tipo: "atalhos"; pedidos: string[] };

/**
 * Serve uma rodada: escolhe o texto (ou gera o de números, ou sorteia as
 * questões), grava a sessão com nonce e validade e devolve o que a tela
 * mostra — nunca a alternativa certa.
 *
 * Valendo, a sessão grava o dia, e a chave única deixa uma por dia no mesmo
 * nível. Enviada, a tentativa do dia acabou. Não enviada (a pessoa cancelou,
 * saiu no meio ou deixou o tempo acabar), ela é retomada com o MESMO conteúdo
 * e o tempo zerado (melhoria-886): cancelar não gasta a tentativa e também não
 * troca o texto ou as questões. O conteúdo é escolhido antes de gravar: sem
 * texto no nível, nada é gravado.
 */
export async function comecarRodada(ctx: Quem, raw: unknown): Promise<RodadaServida | { erro: string }> {
  if (!(await ligada(ctx))) return { erro: "A Academia não está disponível." };
  if (!podeFazerTeste(ctx)) return { erro: motivoSemTeste(ctx) };
  const parsed = comecarSchema.safeParse(raw);
  if (!parsed.success) return { erro: "Escolha o teste e o nível." };
  const { teste, nivel, valendo } = parsed.data;
  const db = getPrisma();
  const agora = new Date();
  const diaValendo = diaValendoDaSessao(valendo, agora);

  let retomada: { id: string; payload: Payload | null } | null = null;
  if (diaValendo) {
    const deHoje = await db.academiaSessao.findFirst({ where: { userId: ctx.userId, teste, nivel, diaValendo }, select: { id: true, submittedAt: true, payload: true } });
    const caso = tentativaDeHoje(deHoje);
    if (caso === "usada") return { erro: jaUsada(teste, nivel) };
    if (caso === "retomar" && deHoje) retomada = { id: deHoje.id, payload: deHoje.payload as unknown as Payload | null };
  }

  // Retomando, o mesmo conteúdo; se ele não serve mais (questão apagada), sorteia outro.
  const conteudo = (retomada && (await conteudoDoPayload(ctx.tenantId, teste, retomada.payload))) || (await sortearConteudo(ctx.tenantId, teste, nivel));
  if ("erro" in conteudo) return conteudo;
  const { payload, paraTela } = conteudo;

  const nonce = randomBytes(16).toString("hex");
  const expiraEm = new Date(agora.getTime() + VALIDADE_DA_SESSAO_MS[teste]);
  try {
    let sessaoId: string;
    if (retomada) {
      // Nonce novo: a aba antiga, se ainda aberta, não envia mais.
      const { count } = await db.academiaSessao.updateMany({
        where: { id: retomada.id, submittedAt: null },
        data: { nonce, payload, startedAt: agora, expiresAt: expiraEm },
      });
      // Enviada nesse meio-tempo (outra aba): a tentativa acabou.
      if (count === 0) return { erro: jaUsada(teste, nivel) };
      sessaoId = retomada.id;
    } else {
      const sessao = await db.academiaSessao.create({
        data: { tenantId: ctx.tenantId, userId: ctx.userId, teste, nivel, valendo, diaValendo, nonce, payload, startedAt: agora, expiresAt: expiraEm },
        select: { id: true },
      });
      sessaoId = sessao.id;
    }
    const base = { sessaoId, nonce, nivel, valendo, expiraEm: expiraEm.toISOString() };
    if ("pedidos" in paraTela) return { ...base, teste: "atalhos", pedidos: paraTela.pedidos };
    return "texto" in paraTela
      ? { ...base, teste: teste as "digitacao" | "numeros", texto: paraTela.texto }
      : { ...base, teste: "logica", questoes: paraTela.questoes };
  } catch (e) {
    // Duas abas começando juntas: a chave única deixa entrar só uma.
    if (isPrismaUniqueError(e)) return { erro: jaUsada(teste, nivel) };
    throw e;
  }
}

type ParaTela =
  | { texto: string }
  | { questoes: Extract<RodadaServida, { teste: "logica" }>["questoes"] }
  | { pedidos: Extract<RodadaServida, { teste: "atalhos" }>["pedidos"] };
type Conteudo = { payload: Payload; paraTela: ParaTela };

const pedidosNaTela = (pedidos: string[]): Extract<RodadaServida, { teste: "atalhos" }>["pedidos"] =>
  pedidos.flatMap((id) => {
    const a = atalhoPorId(id);
    return a ? [{ id: a.id, acao: a.acao, onde: a.onde }] : [];
  });

/** O conteúdo novo da rodada: o texto, os números, as questões ou os atalhos sorteados. */
async function sortearConteudo(tenantId: string, teste: Teste, nivel: Nivel): Promise<Conteudo | { erro: string }> {
  const db = getPrisma();
  if (teste === "atalhos") {
    const pedidos = sortearPedidos(nivel, () => randomInt(1_000_000) / 1_000_000);
    return { payload: { tipo: "atalhos", pedidos }, paraTela: { pedidos: pedidosNaTela(pedidos) } };
  }
  if (teste === "numeros") {
    const semente = randomInt(2 ** 31 - 1);
    const texto = gerarTextoDeNumeros(nivel, semente);
    return { payload: { tipo: "texto", texto, semente }, paraTela: { texto } };
  }
  if (teste === "digitacao") {
    const where = { tenantId, nivel, ativo: true };
    const quantos = await db.academiaTexto.count({ where });
    if (quantos === 0) return { erro: semConteudo(teste, nivel) };
    const escolhido = await db.academiaTexto.findFirst({ where, orderBy: { id: "asc" }, skip: randomInt(quantos), select: { id: true, conteudo: true } });
    if (!escolhido) return { erro: semConteudo(teste, nivel) };
    const texto = escolhido.conteudo.replace(/\r\n/g, "\n").trim();
    return { payload: { tipo: "texto", texto, textoId: escolhido.id }, paraTela: { texto } };
  }
  const ids = await db.academiaQuestao.findMany({ where: { tenantId, nivel, ativo: true }, select: { id: true }, take: 2000 });
  if (ids.length === 0) return { erro: semConteudo(teste, nivel) };
  const sorteadas = embaralhar(ids.map((q) => q.id)).slice(0, QUESTOES_POR_RODADA);
  const questoes = await questoesNaOrdem(tenantId, sorteadas);
  return {
    payload: { tipo: "questoes", questoes: questoes.map((q) => ({ id: q.id, correta: q.correta })) },
    paraTela: { questoes: questoes.map(naTela) },
  };
}

/** A questão como a tela mostra: sem a alternativa certa. */
const naTela = (q: { id: string; enunciado: string; imagemUrl: string | null; alternativas: ReturnType<typeof lerAlternativas> }) => ({ id: q.id, enunciado: q.enunciado, imagemUrl: q.imagemUrl, alternativas: q.alternativas });

/** As questões pelos ids, na ordem pedida, com a certa (só para o payload) e o que a tela mostra. */
async function questoesNaOrdem(tenantId: string, ids: string[]) {
  const lidas = await getPrisma().academiaQuestao.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, enunciado: true, imagemUrl: true, alternativas: true, correta: true },
  });
  const porId = new Map(lidas.map((q) => [q.id, q]));
  return ids.flatMap((id) => {
    const q = porId.get(id);
    return q ? [{ id: q.id, enunciado: q.enunciado, imagemUrl: q.imagemUrl, alternativas: lerAlternativas(q.alternativas), correta: q.correta }] : [];
  });
}

/**
 * O conteúdo da sessão retomada, refeito a partir do que foi servido. Nulo
 * quando não dá para repetir igual (questão apagada, payload de outro teste):
 * aí a rodada sorteia de novo.
 */
async function conteudoDoPayload(tenantId: string, teste: Teste, payload: Payload | null): Promise<Conteudo | null> {
  if (!payload) return null;
  if (payload.tipo === "texto" && (teste === "digitacao" || teste === "numeros")) return { payload, paraTela: { texto: payload.texto } };
  if (payload.tipo === "atalhos" && teste === "atalhos") return { payload, paraTela: { pedidos: pedidosNaTela(payload.pedidos) } };
  if (payload.tipo === "questoes" && teste === "logica") {
    const ids = payload.questoes.map((q) => q.id);
    const questoes = await questoesNaOrdem(tenantId, ids);
    if (questoes.length !== ids.length) return null;
    // A certa vem do payload servido, e não do cadastro, que pode ter mudado.
    return { payload, paraTela: { questoes: questoes.map(naTela) } };
  }
  return null;
}

const jaUsada = (teste: Teste, nivel: Nivel) =>
  `Você já usou hoje a tentativa valendo de ${ROTULO_DO_TESTE[teste]} no nível ${ROTULO_DO_NIVEL[nivel]}. Volte amanhã, tente outro nível ou treine à vontade no Treino livre.`;
const semConteudo = (teste: Teste, nivel: Nivel) =>
  `Ainda não há ${teste === "logica" ? "questões" : "textos"} de ${ROTULO_DO_TESTE[teste]} no nível ${ROTULO_DO_NIVEL[nivel]}. Peça a quem administra a Academia para cadastrar.`;

const telemetriaSchema = z
  .object({
    colagens: z.number().int().min(0), maiorSalto: z.number().int().min(0), teclas: z.number().int().min(0),
    intervaloMedioMs: z.number().min(0), desvioDoIntervaloMs: z.number().min(0), sintetico: z.boolean(),
    pressoes: z.number().int().min(0), pressaoMediaMs: z.number().min(0), desvioDaPressaoMs: z.number().min(0),
  })
  .partial();
const envioDaDigitacaoSchema = z.object({
  sessaoId: z.string().min(1).max(64),
  nonce: z.string().length(32),
  digitado: z.string().max(5000),
  duracaoMs: z.number().finite().min(0).max(30 * 60_000),
  telemetria: telemetriaSchema.optional(),
});
const envioDaLogicaSchema = z.object({
  sessaoId: z.string().min(1).max(64),
  nonce: z.string().length(32),
  respostas: z.array(z.number().int().min(0).max(20).nullable()).max(50),
  duracaoMs: z.number().finite().min(0).max(30 * 60_000),
});
const envioDosAtalhosSchema = z.object({
  sessaoId: z.string().min(1).max(64),
  nonce: z.string().length(32),
  respostas: z.array(z.string().max(40).nullable()).max(200),
  duracaoMs: z.number().finite().min(0).max(30 * 60_000),
});

const mesmoNonce = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Confere a sessão e a marca como enviada, de uma vez: o `updateMany` com
 * `submittedAt: null` deixa passar um envio só, mesmo com dois cliques.
 * Envio recusado pela correção também fecha a sessão — sem reenviar com outros
 * números.
 */
type TesteDaSessao = Teste | typeof TESTE_DO_DESAFIO;
type SessaoFechada = { id: string; teste: TesteDaSessao; nivel: Nivel; valendo: boolean; payload: Payload | null; startedAt: Date };

async function fecharSessao(ctx: Quem, sessaoId: string, nonce: string, testes: readonly TesteDaSessao[], agora: Date): Promise<{ erro: string } | { sessao: SessaoFechada }> {
  const db = getPrisma();
  const s = await db.academiaSessao.findFirst({
    where: { id: sessaoId, tenantId: ctx.tenantId, userId: ctx.userId },
    select: { id: true, teste: true, nivel: true, valendo: true, nonce: true, payload: true, startedAt: true, expiresAt: true, submittedAt: true },
  });
  if (!s || !(testes as readonly string[]).includes(s.teste) || !ehNivel(s.nivel) || !mesmoNonce(s.nonce, nonce)) return { erro: "Rodada não encontrada. Comece de novo." };
  if (s.submittedAt) return { erro: "Esta rodada já foi enviada." };
  if (agora.getTime() > s.expiresAt.getTime()) return { erro: "O tempo desta rodada acabou. Comece outra." };
  const { count } = await db.academiaSessao.updateMany({ where: { id: s.id, submittedAt: null }, data: { submittedAt: agora } });
  if (count === 0) return { erro: "Esta rodada já foi enviada." };
  return { sessao: { id: s.id, teste: s.teste as TesteDaSessao, nivel: s.nivel, valendo: s.valendo, payload: s.payload as unknown as Payload | null, startedAt: s.startedAt } };
}

/** O mês e o dia do resultado, em São Paulo — o dia conta a sequência do desafio (Fase 2). */
const quandoDoResultado = (agora: Date) => ({ mes: mesDoInstante(agora), dia: diaDoInstante(agora) });

/** Digitação, números e o desafio do dia (que é digitação, com o texto do dia). */
export async function enviarDigitacao(ctx: Quem, raw: unknown): Promise<ResultadoDoEnvio> {
  if (!(await ligada(ctx))) return { ok: false, erro: "A Academia não está disponível." };
  const parsed = envioDaDigitacaoSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, erro: "Envio inválido. Comece de novo." };
  const agora = new Date();
  const fechada = await fecharSessao(ctx, parsed.data.sessaoId, parsed.data.nonce, ["digitacao", "numeros", TESTE_DO_DESAFIO], agora);
  if ("erro" in fechada) return { ok: false, erro: fechada.erro };
  const { sessao } = fechada;
  if (sessao.payload?.tipo !== "texto") return { ok: false, erro: "Rodada não encontrada. Comece de novo." };
  const desafio = sessao.teste === TESTE_DO_DESAFIO;
  const teste: "digitacao" | "numeros" = sessao.teste === "numeros" ? "numeros" : "digitacao";

  const r = avaliarDigitacao({
    teste,
    servido: sessao.payload.texto,
    digitado: parsed.data.digitado,
    duracaoDoNavegadorMs: parsed.data.duracaoMs,
    decorridoNoServidorMs: agora.getTime() - sessao.startedAt.getTime(),
    telemetria: parsed.data.telemetria,
  });
  if (!r.ok) return { ok: false, erro: `Resultado descartado: ${r.motivo}` };

  const { id: resultadoId } = await getPrisma().academiaResultado.create({
    data: {
      tenantId: ctx.tenantId, userId: ctx.userId, sectorCode: setorDoResultado(ctx), teste: sessao.teste, nivel: sessao.nivel,
      ...quandoDoResultado(agora), ppm: r.ppm, precisao: r.precisao, duracaoMs: r.duracaoMs, valendo: sessao.valendo, sessaoId: sessao.id,
    },
    select: { id: true },
  });
  const base = {
    ok: true as const, teste, nivel: sessao.nivel, valendo: sessao.valendo, ppm: r.ppm, acertos: null, total: null, precisao: r.precisao, duracaoMs: r.duracaoMs,
    resultadoId,
  };
  return desafio ? { ...base, desafio: { sequencia: await sequenciaDaPessoa(ctx, agora) } } : base;
}

/** Atalhos (Fase 2): as teclas apertadas, na ordem dos pedidos servidos. */
export async function enviarAtalhos(ctx: Quem, raw: unknown): Promise<ResultadoDoEnvio> {
  if (!(await ligada(ctx))) return { ok: false, erro: "A Academia não está disponível." };
  const parsed = envioDosAtalhosSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, erro: "Envio inválido. Comece de novo." };
  const agora = new Date();
  const fechada = await fecharSessao(ctx, parsed.data.sessaoId, parsed.data.nonce, ["atalhos"], agora);
  if ("erro" in fechada) return { ok: false, erro: fechada.erro };
  const { sessao } = fechada;
  if (sessao.payload?.tipo !== "atalhos") return { ok: false, erro: "Rodada não encontrada. Comece de novo." };

  const r = avaliarAtalhos({
    pedidos: sessao.payload.pedidos,
    respostas: parsed.data.respostas,
    duracaoDoNavegadorMs: parsed.data.duracaoMs,
    decorridoNoServidorMs: agora.getTime() - sessao.startedAt.getTime(),
  });
  if (!r.ok) return { ok: false, erro: `Resultado descartado: ${r.motivo}` };
  if (r.total === 0) return { ok: false, erro: "Nenhum atalho respondido: a rodada não conta." };

  const { id: resultadoId } = await getPrisma().academiaResultado.create({
    data: {
      tenantId: ctx.tenantId, userId: ctx.userId, sectorCode: setorDoResultado(ctx), teste: "atalhos", nivel: sessao.nivel,
      ...quandoDoResultado(agora), acertos: r.acertos, total: r.total, precisao: r.precisao, duracaoMs: r.duracaoMs, valendo: sessao.valendo, sessaoId: sessao.id,
    },
    select: { id: true },
  });
  return {
    ok: true, teste: "atalhos", nivel: sessao.nivel, valendo: sessao.valendo, ppm: null, acertos: r.acertos, total: r.total,
    precisao: r.precisao, duracaoMs: r.duracaoMs, correcao: r.correcao, resultadoId,
  };
}

export async function enviarLogica(ctx: Quem, raw: unknown): Promise<ResultadoDoEnvio> {
  if (!(await ligada(ctx))) return { ok: false, erro: "A Academia não está disponível." };
  const parsed = envioDaLogicaSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, erro: "Envio inválido. Comece de novo." };
  const agora = new Date();
  const fechada = await fecharSessao(ctx, parsed.data.sessaoId, parsed.data.nonce, ["logica"], agora);
  if ("erro" in fechada) return { ok: false, erro: fechada.erro };
  const { sessao } = fechada;
  if (sessao.payload?.tipo !== "questoes") return { ok: false, erro: "Rodada não encontrada. Comece de novo." };

  const r = avaliarLogica({
    corretas: sessao.payload.questoes.map((q) => q.correta),
    respostas: parsed.data.respostas,
    duracaoDoNavegadorMs: parsed.data.duracaoMs,
    decorridoNoServidorMs: agora.getTime() - sessao.startedAt.getTime(),
  });
  if (!r.ok) return { ok: false, erro: `Resultado descartado: ${r.motivo}` };

  const { id: resultadoId } = await getPrisma().academiaResultado.create({
    data: {
      tenantId: ctx.tenantId, userId: ctx.userId, sectorCode: setorDoResultado(ctx), teste: "logica", nivel: sessao.nivel,
      ...quandoDoResultado(agora), acertos: r.acertos, total: r.total, precisao: r.precisao, duracaoMs: r.duracaoMs, valendo: sessao.valendo, sessaoId: sessao.id,
    },
    select: { id: true },
  });
  return {
    ok: true, teste: "logica", nivel: sessao.nivel, valendo: sessao.valendo, ppm: null, acertos: r.acertos, total: r.total, precisao: r.precisao, duracaoMs: r.duracaoMs,
    resultadoId,
  };
}

// ─── Preferência ─────────────────────────────────────────────────────────────

/** "Aparecer no ranking" é da própria pessoa — como as preferências de notificação. */
export async function gravarPreferencia(ctx: Quem, aparecer: boolean): Promise<{ ok: true } | { erro: string }> {
  if (!(await ligada(ctx))) return { erro: "A Academia não está disponível." };
  if (ctx.subscriptionReadOnly) return { erro: "O escritório está em modo somente leitura." };
  await getPrisma().academiaPreferencia.upsert({
    where: { userId: ctx.userId },
    create: { tenantId: ctx.homeTenantId, userId: ctx.userId, aparecerNoRanking: aparecer },
    update: { aparecerNoRanking: aparecer },
  });
  return { ok: true };
}

// ─── Administração ───────────────────────────────────────────────────────────

async function podeAdministrar(ctx: Quem): Promise<boolean> {
  return podeAdministrarAcademia(ctx) && (await ligada(ctx));
}
const SEM_PERMISSAO = { erro: "Só quem administra a Academia (Administrador, Super Admin ou a coordenação da Tech) pode alterar isto." };

// ─── Saúde do banco (7B, MEL-971) ────────────────────────────────────────────

/**
 * Quantos textos e questões ativos há em cada nível — a faixa do topo da
 * Administração. Duas contagens pelo índice (tenantId, nivel, ativo).
 */
export async function ativosDoBanco(tenantId: string): Promise<Record<Banco, AtivosPorNivel>> {
  const db = getPrisma();
  const where = { tenantId, ativo: true };
  const [textos, questoes] = await Promise.all([
    db.academiaTexto.groupBy({ by: ["nivel"], where, _count: { _all: true } }),
    db.academiaQuestao.groupBy({ by: ["nivel"], where, _count: { _all: true } }),
  ]);
  const porNivel = (linhas: { nivel: string; _count: { _all: number } }[]) => {
    const c: AtivosPorNivel = { facil: 0, medio: 0, dificil: 0 };
    for (const l of linhas) if (ehNivel(l.nivel)) c[l.nivel] += l._count._all;
    return c;
  };
  return { textos: porNivel(textos), questoes: porNivel(questoes) };
}

/**
 * Quantas vezes cada texto saiu nas rodadas (valendo, treino e desafio do dia)
 * e o PPM médio de quem terminou. O id do texto mora no `payload` da sessão
 * (não há coluna), então a conta é uma consulta crua que lê o JSON; a rodada
 * retomada é a mesma sessão e conta uma vez. Sem migration. Se o banco
 * recusar a consulta, a lista sai sem os números (e o erro vai para o log).
 */
async function usoDosTextos(tenantId: string): Promise<ReturnType<typeof usoPorId>> {
  try {
    const linhas = await getPrisma().$queryRaw<LinhaDoUso[]>`
      SELECT JSON_UNQUOTE(JSON_EXTRACT(s.payload, '$.textoId')) AS id, COUNT(*) AS sorteado, AVG(r.ppm) AS media
      FROM academia_sessoes s
      LEFT JOIN academia_resultados r ON r.sessaoId = s.id
      WHERE s.tenantId = ${tenantId} AND s.teste IN ('digitacao', ${TESTE_DO_DESAFIO})
      GROUP BY JSON_UNQUOTE(JSON_EXTRACT(s.payload, '$.textoId'))`;
    return usoPorId(linhas);
  } catch (err) {
    console.error("[academia] uso dos textos", err);
    return new Map();
  }
}

/**
 * Quantas vezes cada questão saiu nas rodadas de lógica: a sessão guarda a
 * lista das questões servidas no `payload`, aberta pelo JSON_TABLE (MySQL 8).
 * A taxa de acerto por questão não existe: o resultado guarda só o total da
 * rodada, não a resposta de cada questão.
 */
async function usoDasQuestoes(tenantId: string): Promise<ReturnType<typeof usoPorId>> {
  try {
    const linhas = await getPrisma().$queryRaw<LinhaDoUso[]>`
      SELECT q.questaoId AS id, COUNT(*) AS sorteado
      FROM academia_sessoes s,
        JSON_TABLE(s.payload, '$.questoes[*]' COLUMNS (questaoId VARCHAR(191) PATH '$.id')) AS q
      WHERE s.tenantId = ${tenantId} AND s.teste = 'logica'
      GROUP BY q.questaoId`;
    return usoPorId(linhas);
  } catch (err) {
    console.error("[academia] uso das questões", err);
    return new Map();
  }
}

export async function listarTextos(tenantId: string): Promise<TextoNaTela[]> {
  const [textos, uso] = await Promise.all([
    getPrisma().academiaTexto.findMany({
      where: { tenantId }, orderBy: [{ ativo: "desc" }, { createdAt: "desc" }], take: 500,
      select: { id: true, nivel: true, conteudo: true, ativo: true, origemHubId: true, createdAt: true },
    }),
    usoDosTextos(tenantId),
  ]);
  // Pela dificuldade, os ativos primeiro e o mais novo no alto (04/12/2026, MEL-1073).
  return ordemDoBanco(textos.flatMap((t) =>
    ehNivel(t.nivel)
      ? [{
          id: t.id, nivel: t.nivel, conteudo: t.conteudo, ativo: t.ativo, doHub: Boolean(t.origemHubId), criadoEm: t.createdAt.toISOString(),
          sorteado: uso.get(t.id)?.sorteado ?? 0, mediaPpm: uso.get(t.id)?.mediaPpm ?? null,
        }]
      : [],
  ));
}

export const TAMANHO_DO_TEXTO = { minimo: 40, maximo: 1500 } as const;
const textoSchema = z.object({
  id: z.string().max(64).optional(),
  nivel: z.enum(NIVEIS, { error: "Escolha o nível." }),
  conteudo: z
    .string({ error: "Escreva o texto." })
    .transform((s) => s.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim())
    .pipe(z.string().min(TAMANHO_DO_TEXTO.minimo, `Use pelo menos ${TAMANHO_DO_TEXTO.minimo} caracteres.`).max(TAMANHO_DO_TEXTO.maximo, `Use até ${TAMANHO_DO_TEXTO.maximo} caracteres.`)),
  ativo: z.boolean().default(true),
});

export async function salvarTexto(ctx: Quem, raw: unknown): Promise<{ ok: true } | { erro: string }> {
  if (!(await podeAdministrar(ctx))) return SEM_PERMISSAO;
  const parsed = textoSchema.safeParse(raw);
  if (!parsed.success) return { erro: parsed.error.issues[0].message };
  const { id, ...dados } = parsed.data;
  const db = getPrisma();
  if (id) {
    const { count } = await db.academiaTexto.updateMany({ where: { id, tenantId: ctx.tenantId }, data: dados });
    if (count === 0) return { erro: "Texto não encontrado." };
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.texto.update", entityType: "AcademiaTexto", entityId: id, metadata: { nivel: dados.nivel, ativo: dados.ativo } });
    return { ok: true };
  }
  const criado = await db.academiaTexto.create({ data: { tenantId: ctx.tenantId, createdById: ctx.userId, ...dados }, select: { id: true } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.texto.create", entityType: "AcademiaTexto", entityId: criado.id, metadata: { nivel: dados.nivel } });
  return { ok: true };
}

export async function listarQuestoes(tenantId: string): Promise<QuestaoNaTela[]> {
  const [questoes, uso] = await Promise.all([
    getPrisma().academiaQuestao.findMany({
      where: { tenantId }, orderBy: [{ ativo: "desc" }, { createdAt: "desc" }], take: 500,
      select: { id: true, nivel: true, enunciado: true, imagemUrl: true, alternativas: true, correta: true, ativo: true, origemHubId: true, createdAt: true },
    }),
    usoDasQuestoes(tenantId),
  ]);
  return ordemDoBanco(questoes.flatMap((q) =>
    ehNivel(q.nivel)
      ? [{
          id: q.id, nivel: q.nivel, enunciado: q.enunciado, imagemUrl: q.imagemUrl, alternativas: lerAlternativas(q.alternativas), correta: q.correta, ativo: q.ativo,
          doHub: Boolean(q.origemHubId), criadoEm: q.createdAt.toISOString(), sorteado: uso.get(q.id)?.sorteado ?? 0,
        }]
      : [],
  ));
}

export async function salvarQuestao(ctx: Quem, raw: unknown): Promise<{ ok: true } | { erro: string }> {
  if (!(await podeAdministrar(ctx))) return SEM_PERMISSAO;
  const id = typeof (raw as { id?: unknown })?.id === "string" ? ((raw as { id: string }).id) : null;
  const parsed = questaoSchema.safeParse(raw);
  if (!parsed.success) return { erro: parsed.error.issues[0].message };
  const q = parsed.data;
  // Só o que tem conteúdo vai para o banco: nada de `{}` nem chave vazia.
  const alternativas = q.alternativas.map((a) => ({ ...(a.texto ? { texto: a.texto } : {}), ...(a.imagemUrl ? { imagemUrl: a.imagemUrl } : {}) }));
  const dados = { nivel: q.nivel, enunciado: q.enunciado, imagemUrl: q.imagemUrl ?? null, alternativas, correta: q.correta, ativo: q.ativo };
  const db = getPrisma();
  if (id) {
    const { count } = await db.academiaQuestao.updateMany({ where: { id, tenantId: ctx.tenantId }, data: dados });
    if (count === 0) return { erro: "Questão não encontrada." };
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.questao.update", entityType: "AcademiaQuestao", entityId: id, metadata: { nivel: q.nivel, ativo: q.ativo } });
    return { ok: true };
  }
  const criada = await db.academiaQuestao.create({ data: { tenantId: ctx.tenantId, createdById: ctx.userId, ...dados }, select: { id: true } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.questao.create", entityType: "AcademiaQuestao", entityId: criada.id, metadata: { nivel: q.nivel } });
  return { ok: true };
}

// ─── Excluir do banco (04/12/2026, Ajustes Gerais 2, ponto 15, MEL-1073) ────
//
// Era só desligar. Excluir é seguro para os resultados: cada rodada guardou a
// própria cópia do texto ou das questões (`AcademiaSessao.payload`), e o
// resultado não aponta para o cadastro. Some o "Sorteado" e a "Média" do item.
// O que veio do 41 Hub volta se a importação rodar de novo. Só o Administrador
// e o Super Admin excluem (regra de 13/10/2026); a coordenação da Tech desliga.
const SEM_PERMISSAO_DE_EXCLUIR = { erro: "Só o Administrador ou o Super Admin exclui. Para tirar do sorteio, desligue." };

export async function excluirTexto(ctx: Quem, id: unknown): Promise<{ ok: true } | { erro: string }> {
  if (!(await podeAdministrar(ctx)) || !podeExcluirDoBanco(ctx)) return SEM_PERMISSAO_DE_EXCLUIR;
  if (typeof id !== "string" || !id || id.length > 64) return { erro: "Texto não encontrado." };
  const { count } = await getPrisma().academiaTexto.deleteMany({ where: { id, tenantId: ctx.tenantId } });
  if (count === 0) return { erro: "Texto não encontrado." };
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.texto.delete", entityType: "AcademiaTexto", entityId: id });
  return { ok: true };
}

export async function excluirQuestao(ctx: Quem, id: unknown): Promise<{ ok: true } | { erro: string }> {
  if (!(await podeAdministrar(ctx)) || !podeExcluirDoBanco(ctx)) return SEM_PERMISSAO_DE_EXCLUIR;
  if (typeof id !== "string" || !id || id.length > 64) return { erro: "Questão não encontrada." };
  const { count } = await getPrisma().academiaQuestao.deleteMany({ where: { id, tenantId: ctx.tenantId } });
  if (count === 0) return { erro: "Questão não encontrada." };
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.questao.delete", entityType: "AcademiaQuestao", entityId: id });
  return { ok: true };
}

/**
 * Os prêmios dos meses pedidos (o do pódio e o da maior evolução), para a tela
 * de administração: o texto guardado e o interruptor de cada um (MEL-1143).
 */
export async function premiosDosMeses(tenantId: string, meses: string[]): Promise<Record<string, PremiosDoMesNaAdministracao>> {
  const linhas = await getPrisma().academiaPremio.findMany({
    where: { tenantId, mes: { in: meses } },
    select: { mes: true, texto: true, textoEvolucao: true, podioLigado: true, evolucaoLigada: true },
  });
  return Object.fromEntries(
    linhas.map((l) => [l.mes, { podio: l.texto, evolucao: l.textoEvolucao ?? "", podioLigado: l.podioLigado, evolucaoLigada: l.evolucaoLigada }]),
  );
}

const premioSchema = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o mês."),
  texto: z.string().trim().max(200, "Use até 200 caracteres."),
  // Fase 2: o prêmio da maior evolução. Sem o campo (tela antiga), fica como está.
  textoEvolucao: z.string().trim().max(200, "Use até 200 caracteres.").optional(),
  // Os interruptores (06/12/2026, MEL-1143). Sem eles (tela antiga), o texto diz se está ligado.
  podioLigado: z.boolean().optional(),
  evolucaoLigada: z.boolean().optional(),
});

/**
 * Grava os prêmios do mês. Desligado, o texto fica guardado (MEL-1143); sem
 * texto nenhum, a linha do mês sai.
 */
export async function salvarPremio(ctx: Quem, raw: unknown): Promise<{ ok: true } | { erro: string }> {
  if (!(await podeAdministrar(ctx))) return SEM_PERMISSAO;
  const parsed = premioSchema.safeParse(raw);
  if (!parsed.success) return { erro: parsed.error.issues[0].message };
  const { mes, texto } = parsed.data;
  const db = getPrisma();
  const atual = await db.academiaPremio.findUnique({ where: { tenantId_mes: { tenantId: ctx.tenantId, mes } }, select: { textoEvolucao: true, evolucaoLigada: true } });
  const textoEvolucao = parsed.data.textoEvolucao ?? atual?.textoEvolucao ?? "";
  const pedido = {
    texto,
    textoEvolucao,
    podioLigado: parsed.data.podioLigado ?? Boolean(texto),
    evolucaoLigada: parsed.data.evolucaoLigada ?? (parsed.data.textoEvolucao === undefined ? (atual?.evolucaoLigada ?? false) && Boolean(textoEvolucao) : Boolean(textoEvolucao)),
  };
  const erro = erroDoPremio(pedido);
  if (erro) return { erro };
  if (premioSemNada(pedido)) {
    await db.academiaPremio.deleteMany({ where: { tenantId: ctx.tenantId, mes } });
  } else {
    const dados = { texto, textoEvolucao: textoEvolucao || null, podioLigado: pedido.podioLigado, evolucaoLigada: pedido.evolucaoLigada, updatedById: ctx.userId };
    await db.academiaPremio.upsert({
      where: { tenantId_mes: { tenantId: ctx.tenantId, mes } },
      create: { tenantId: ctx.tenantId, mes, ...dados },
      update: dados,
    });
  }
  await logAudit({
    tenantId: ctx.tenantId, userId: ctx.userId, action: "academia.premio.update", entityType: "AcademiaPremio", entityId: mes,
    metadata: { mes, texto: texto || null, textoEvolucao: textoEvolucao || null, podioLigado: pedido.podioLigado, evolucaoLigada: pedido.evolucaoLigada },
  });
  return { ok: true };
}
