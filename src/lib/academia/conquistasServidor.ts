// As conquistas da Academia no banco. Até a 7C moravam em `hallServidor.ts`
// (`conquistasDaPessoa`); com as 13 novas (Ajustes Gerais 7C, FUN-972,
// 02/12/2026) vieram para cá: os fatos da pessoa (`fatosDaPessoa`), a tela do
// Início e a gravação da data em que cada conquista saiu, que vai para o Feed
// (`atualizarConquistas`).
//
// Custo: tudo é da própria pessoa, pelos índices de `userId` (resultados por
// (userId, teste, mes) e (userId, teste, dia), Hall por (userId, categoria),
// parabéns por (paraUserId, mes)), e roda quando ELA faz uma rodada ou abre o
// Início — nunca para o escritório inteiro. A "Virada" lê os resultados
// valendo da pessoa em 4 meses (o do resultado e os 3 anteriores) de uma vez,
// pelo índice (userId, teste, mes); a "Mão cirúrgica", as últimas 500
// digitações do Médio e do Difícil.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { isPrismaMissingTableError, isPrismaUniqueError } from "@/lib/prismaErrors";
import {
  LOGICA_RAPIDA_MS, VELOCISTA, codigosQueTem, conquistaPorCodigo, conquistasDe, type ConquistaNaTela, type FatosDasConquistas,
} from "./conquistas";
import {
  evolucaoDaPessoa, maiorDiaCheio, maiorSerieComPrecisaoTotal, maiorSerieDeMetas, maiorSerieNoPodio, maisParabensNumMes, maisPrimeirosNoMesmoMes,
  mesesDaVirada, mesesSemFalta,
} from "./fatos";
import { CHAVE_DA_MARCA, TIPO_DA_MARCA, chaveDaConquista } from "./feed";
import { CATEGORIA_DA_EVOLUCAO } from "./hall";
import { fecharMesesPendentes } from "./hallServidor";
import { conquistasPerto, type ConquistaPerto } from "./inicio";
import { historicoDasMetas } from "./metaServidor";
import { TESTES, TESTE_DO_DESAFIO, diaDoInstante, ehNivel, mesDoInstante } from "./regras";
import { feriadosDaSequencia, sequenciaDaPessoa } from "./servidor";

type Quem = Pick<AuthContext, "tenantId" | "userId">;

/** Sem a migration da 7C, o que vem das tabelas novas fica vazio — a tela não cai. */
async function seTiverTabela<T>(ler: Promise<T>, vazio: T): Promise<T> {
  try {
    return await ler;
  } catch (e) {
    if (isPrismaMissingTableError(e)) return vazio;
    throw e;
  }
}

/** Teto das digitações lidas para a "Mão cirúrgica" (as mais recentes). */
const TETO_DA_SERIE = 500;

/**
 * Os fatos das conquistas de quem olha. `sequenciaAtual` vai para as "perto
 * de sair"; `parabensNoMes`, para o Início (o ranking, o Hall e o Feed).
 */
export async function fatosDaPessoa(ctx: Quem, agora: Date = new Date()): Promise<{ fatos: FatosDasConquistas; sequenciaAtual: number; parabensNoMes: number }> {
  const db = getPrisma();
  const doTeste = (teste: string) => ({ userId: ctx.userId, teste, valendo: true });
  const hoje = diaDoInstante(agora);
  const mes = mesDoInstante(agora);
  const [
    algum, desafios, sequencia, ppm, perfeita, atalhos, noHall, parabensDoRanking, parabensDoFeed,
    velocista, precisoes, logicaRapida, atalhosDificil, porDia, feriados, paraVirada, metas,
  ] = await Promise.all([
    db.academiaResultado.findFirst({ where: { userId: ctx.userId, teste: { in: [...TESTES] }, valendo: true }, select: { id: true } }),
    db.academiaResultado.count({ where: { userId: ctx.userId, teste: TESTE_DO_DESAFIO } }),
    sequenciaDaPessoa(ctx, agora),
    db.academiaResultado.aggregate({ where: doTeste("digitacao"), _max: { ppm: true } }),
    db.academiaResultado.findFirst({ where: { ...doTeste("logica"), precisao: { gte: 100 } }, select: { id: true } }),
    db.academiaResultado.aggregate({ where: doTeste("atalhos"), _max: { acertos: true } }),
    db.academiaCampeao.findMany({ where: { userId: ctx.userId }, select: { mes: true, categoria: true, posicao: true }, take: 500 }),
    db.academiaParabens.groupBy({ by: ["mes"], where: { paraUserId: ctx.userId }, _count: { _all: true } }),
    seTiverTabela(db.academiaParabensDoFeed.groupBy({ by: ["mes"], where: { paraUserId: ctx.userId }, _count: { _all: true } }), []),
    // ─── 7C ───
    db.academiaResultado.findFirst({ where: { ...doTeste("digitacao"), ppm: { gte: VELOCISTA.ppm }, precisao: { gte: VELOCISTA.precisao } }, select: { id: true } }),
    db.academiaResultado.findMany({
      where: { ...doTeste("digitacao"), nivel: { in: ["medio", "dificil"] } },
      select: { precisao: true },
      orderBy: { createdAt: "desc" },
      take: TETO_DA_SERIE,
    }),
    db.academiaResultado.findFirst({
      where: { ...doTeste("logica"), nivel: "dificil", precisao: { gte: 100 }, duracaoMs: { lt: LOGICA_RAPIDA_MS } },
      select: { id: true },
    }),
    db.academiaResultado.aggregate({ where: { ...doTeste("atalhos"), nivel: "dificil" }, _max: { acertos: true } }),
    // As tentativas valendo por dia (os 4 testes; o desafio do dia não entra): "Dia cheio" e "Mês sem falta".
    db.academiaResultado.groupBy({
      by: ["dia"],
      where: { userId: ctx.userId, teste: { in: [...TESTES] }, valendo: true, dia: { not: null } },
      _count: { _all: true },
    }),
    feriadosDaSequencia(ctx.tenantId),
    db.academiaResultado.findMany({
      // A "Virada": o mês do resultado (o de agora) e os 3 anteriores, numa leitura só.
      where: { userId: ctx.userId, teste: { in: [...TESTES] }, valendo: true, mes: { in: mesesDaVirada(mes) } },
      select: { teste: true, mes: true, nivel: true, sectorCode: true, ppm: true, acertos: true, total: true, precisao: true, duracaoMs: true },
      take: 3000,
    }),
    seTiverTabela(historicoDasMetas(ctx.userId), []),
  ]);

  const parabensPorMes = (linhas: { mes: string; _count: { _all: number } }[]) => linhas.map((l) => [l.mes, l._count._all] as const);
  const dias = porDia.flatMap((d) => (d.dia ? [[d.dia, d._count._all] as const] : []));
  let maiorEvolucao: number | null = null;
  for (const teste of TESTES) {
    const linhas = paraVirada.flatMap((l) =>
      l.teste === teste && ehNivel(l.nivel) ? [{ ...l, userId: ctx.userId, nivel: l.nivel, precisao: Number(l.precisao) }] : [],
    );
    const e = evolucaoDaPessoa(teste, linhas, mes);
    if (e !== null && (maiorEvolucao === null || e > maiorEvolucao)) maiorEvolucao = e;
  }
  const dosTestes = noHall.filter((c) => c.categoria !== CATEGORIA_DA_EVOLUCAO);

  const fatos: FatosDasConquistas = {
    temResultado: Boolean(algum),
    desafiosFeitos: desafios,
    maiorSequencia: sequencia.maior,
    maiorPpm: ppm._max.ppm,
    logicaPerfeita: Boolean(perfeita),
    maiorAcertoNosAtalhos: atalhos._max.acertos,
    podios: dosTestes.length,
    primeirosLugares: dosTestes.filter((c) => c.posicao === 1).length,
    maioresEvolucoes: noHall.length - dosTestes.length,
    velocista: Boolean(velocista),
    // Lidas da mais nova para a mais antiga: a série é na ordem em que foram feitas.
    maiorSerieDePrecisaoTotal: maiorSerieComPrecisaoTotal(precisoes.map((p) => Number(p.precisao)).reverse()),
    primeirosNoMesmoMes: maisPrimeirosNoMesmoMes(noHall),
    maiorSerieNoPodio: maiorSerieNoPodio(noHall),
    logicaDificilRapida: Boolean(logicaRapida),
    maiorAcertoNosAtalhosDificil: atalhosDificil._max.acertos,
    maiorDiaCheio: maiorDiaCheio(dias),
    mesesSemFalta: mesesSemFalta(dias.map(([d]) => d), hoje, feriados),
    maiorEvolucaoPessoal: maiorEvolucao,
    maisParabensNumMes: maisParabensNumMes(parabensPorMes(parabensDoRanking), parabensPorMes(parabensDoFeed)),
    maiorSerieDeMetas: maiorSerieDeMetas(metas, hoje),
  };
  const noMes = (linhas: { mes: string; _count: { _all: number } }[]) => linhas.find((l) => l.mes === mes)?._count._all ?? 0;
  return { fatos, sequenciaAtual: sequencia.atual, parabensNoMes: noMes(parabensDoRanking) + noMes(parabensDoFeed) };
}

/**
 * Grava a data das conquistas que saíram (o item do Feed). A primeira vez
 * para cada pessoa (sem a marca), tudo o que ela já tem entra "antes do
 * Feed" — conta, mas não aparece —, e a marca fica gravada; daí em diante,
 * cada conquista nova é um item do dia. Idempotente: a chave (pessoa, chave)
 * deixa uma linha só, mesmo com duas abas.
 */
export async function atualizarConquistas(ctx: Quem & Pick<AuthContext, "homeTenantId">, fatos: FatosDasConquistas, agora: Date = new Date()): Promise<void> {
  // Visitando outro escritório (Super Admin), o item iria para o Feed da equipe errada: fica para a volta.
  if (ctx.tenantId !== ctx.homeTenantId) return;
  const db = getPrisma();
  const gravadas = await db.academiaAcontecimento.findMany({
    where: { userId: ctx.userId, tipo: { in: ["conquista", TIPO_DA_MARCA] } },
    select: { chave: true },
    take: 500,
  });
  const ja = new Set(gravadas.map((g) => g.chave));
  const semeada = ja.has(CHAVE_DA_MARCA);
  const novas = codigosQueTem(fatos).filter((c) => !ja.has(chaveDaConquista(c)));
  if (semeada && novas.length === 0) return;
  const dia = diaDoInstante(agora);
  const linhas: { tenantId: string; userId: string; tipo: string; chave: string; codigo: string; valor: string; dia: string; noFeed: boolean }[] = novas.map((codigo) => ({
    tenantId: ctx.tenantId, userId: ctx.userId, tipo: "conquista", chave: chaveDaConquista(codigo), codigo,
    valor: conquistaPorCodigo(codigo)?.titulo ?? codigo, dia, noFeed: semeada,
  }));
  if (!semeada) linhas.push({ tenantId: ctx.tenantId, userId: ctx.userId, tipo: TIPO_DA_MARCA, chave: CHAVE_DA_MARCA, codigo: TIPO_DA_MARCA, valor: "", dia, noFeed: false });
  try {
    await db.academiaAcontecimento.createMany({ data: linhas, skipDuplicates: true });
  } catch (e) {
    if (!isPrismaUniqueError(e)) throw e;
  }
}

/** Atualiza as conquistas sem nunca derrubar quem chamou (a tela, o envio da rodada). */
export async function atualizarConquistasSemCair(ctx: Quem & Pick<AuthContext, "homeTenantId">, fatos: FatosDasConquistas, agora: Date = new Date()): Promise<void> {
  try {
    await atualizarConquistas(ctx, fatos, agora);
  } catch (e) {
    if (!isPrismaMissingTableError(e)) console.error("[academia] conquistas do Feed", e);
  }
}

/** As conquistas de quem olha e os parabéns que ela recebeu no mês (o Início). */
export async function conquistasDaPessoa(
  ctx: Quem & Pick<AuthContext, "homeTenantId">,
  agora: Date = new Date(),
): Promise<{ conquistas: ConquistaNaTela[]; perto: ConquistaPerto[]; parabensNoMes: number }> {
  await fecharMesesPendentes(ctx.tenantId, agora);
  const { fatos, sequenciaAtual, parabensNoMes } = await fatosDaPessoa(ctx, agora);
  // As do Hall (que saem quando o mês fecha) e a "Querido da equipe" ganham a data aqui.
  await atualizarConquistasSemCair(ctx, fatos, agora);
  // As perto de sair (7B, Início): a sequência de agora conta para as de sequência.
  return { conquistas: conquistasDe(fatos), perto: conquistasPerto(fatos, sequenciaAtual), parabensNoMes };
}
