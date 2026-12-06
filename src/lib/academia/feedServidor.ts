// O Feed da Academia no banco (Ajustes Gerais 7C, FUN-972, 02/12/2026 —
// alternativa A "Linha do tempo por dia"). A regra mora em `feed.ts`; aqui se
// grava o acontecimento quando o resultado é gravado, se lê o Feed e se
// grava o "Parabéns" por item.
//
// Quando cada coisa entra:
//   - recorde pessoal e meta batida: na hora do resultado valendo
//     (`registrarDepoisDoResultado`, chamado pelas ações de envio);
//   - conquista: na hora do resultado e na abertura do Início
//     (`atualizarConquistas`) — as do Hall saem quando o mês fecha, e a
//     "Querido da equipe" quando chegam os parabéns: entram no Feed na próxima
//     rodada ou visita da pessoa ao Início.
// Nada é calculado para trás em massa: as conquistas que a pessoa já tinha
// entram "antes do Feed" na primeira leitura dela, sem aparecer.
//
// Quem vê: os colegas do escritório que aparecem no ranking. Quem desligou
// "Aparecer no ranking" some do Feed dos outros e vê só os próprios itens,
// como no ranking. Ninguém comenta: só o Parabéns, um por pessoa e item.
//
// Custo: o Feed lê um escritório pelo índice (tenantId, noFeed, createdAt),
// 30 dias e no máximo 150 itens; os parabéns, pelos ids desses itens.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { notifyUser } from "@/lib/notifications";
import { isPrismaMissingTableError, isPrismaUniqueError } from "@/lib/prismaErrors";
import { conquistaPorCodigo } from "./conquistas";
import { atualizarConquistas, fatosDaPessoa } from "./conquistasServidor";
import {
  DIAS_DO_FEED, ITENS_DO_FEED, TIPOS_DO_FEED, agruparPorDia, chaveDaMeta, chaveDoRecorde, descricaoDoAcontecimento, ehRecorde, ehTipoDoFeed, fraseDoAcontecimento,
  numeroDoRecorde, oQueNoAviso, peloAcontecimento, quemDeuEmTexto, rotuloDoDia, textoDoRecorde, type TipoDoFeed,
} from "./feed";
import { podeMandarParabens } from "./hallServidor";
import { metaEmTexto } from "./metas";
import { metaDeAgoraNoHistorico } from "./metaServidor";
import { CATEGORIA_DA_EVOLUCAO } from "./hall";
import { ROTULO_CURTO_DO_TESTE, diaDoInstante, ehDeDigitar, ehNivel, ehTeste, mesDoInstante, nomeDoMes, type Nivel, type Teste } from "./regras";
import { apareceNoRanking, foraDoRanking, sequenciaDaPessoa } from "./servidor";
import type { FeedNaTela, ItemDoFeed, ParabensParaVoce, ResultadoDoEnvio } from "./tipos";

type Quem = Pick<AuthContext, "userId" | "tenantId" | "homeTenantId" | "role" | "sectors" | "subscriptionReadOnly" | "activeSector">;

// ─── Na hora do resultado ────────────────────────────────────────────────────

type Gravado = { resultadoId: string; teste: Teste; nivel: Nivel; ppm: number | null; acertos: number | null };

/**
 * Depois de um resultado gravado: o recorde, a meta e as conquistas. Nunca
 * derruba o envio — sem a migration, ou com qualquer erro, o resultado já
 * está gravado e o Feed só fica sem o item (o erro vai para o log).
 */
export async function registrarDepoisDoResultado(ctx: Quem, r: ResultadoDoEnvio, agora: Date = new Date()): Promise<void> {
  if (!r.ok) return;
  try {
    // O desafio do dia não entra no ranking, nem conta para recorde ou meta.
    if (r.valendo && !r.desafio && r.resultadoId && ehTeste(r.teste) && ehNivel(r.nivel)) {
      const g: Gravado = { resultadoId: r.resultadoId, teste: r.teste, nivel: r.nivel, ppm: r.ppm, acertos: r.acertos };
      await Promise.all([registrarRecorde(ctx, g, agora), registrarMetaBatida(ctx, g, agora)]);
    }
    const { fatos } = await fatosDaPessoa(ctx, agora);
    await atualizarConquistas(ctx, fatos, agora);
  } catch (e) {
    if (!isPrismaMissingTableError(e)) console.error("[academia] Feed depois do resultado", e);
  }
}

/** Grava o acontecimento; a chave única deixa um só, mesmo com duas abas. */
async function gravarAcontecimento(dados: { tenantId: string; userId: string; tipo: TipoDoFeed; chave: string; codigo: string; nivel?: string | null; valor: string; dia: string }) {
  try {
    await getPrisma().academiaAcontecimento.create({ data: dados, select: { id: true } });
  } catch (e) {
    if (!isPrismaUniqueError(e)) throw e;
  }
}

/** O recorde pessoal no teste e no nível: passou o melhor valendo de antes (sem contar este). */
async function registrarRecorde(ctx: Quem, g: Gravado, agora: Date): Promise<void> {
  const numero = numeroDoRecorde(g.teste, g);
  if (numero <= 0) return;
  const antes = await getPrisma().academiaResultado.aggregate({
    where: { userId: ctx.userId, teste: g.teste, nivel: g.nivel, valendo: true, id: { not: g.resultadoId } },
    _max: { ppm: true, acertos: true },
  });
  const anterior = ehDeDigitar(g.teste) ? antes._max.ppm : antes._max.acertos;
  if (anterior === null || !ehRecorde(anterior, numero)) return;
  await gravarAcontecimento({
    tenantId: ctx.tenantId, userId: ctx.userId, tipo: "recorde", chave: chaveDoRecorde(g.teste, g.nivel, numero), codigo: g.teste, nivel: g.nivel,
    valor: textoDoRecorde(g.teste, g.nivel, numero, anterior), dia: diaDoInstante(agora),
  });
}

/**
 * A meta batida: o resultado é do teste (e do nível) da meta e chega ao alvo.
 * O dia batido é o do PRIMEIRO resultado que chegou lá desde que a meta foi
 * definida; só vira item do Feed quando é este resultado (a meta de antes da
 * 7C já batida entra no histórico, sem aparecer).
 */
async function registrarMetaBatida(ctx: Quem, g: Gravado, agora: Date): Promise<void> {
  const db = getPrisma();
  const meta = await db.academiaMeta.findUnique({
    where: { userId: ctx.userId },
    select: { tenantId: true, teste: true, nivel: true, alvo: true, prazo: true, createdAt: true },
  });
  if (!meta || meta.teste !== g.teste || (meta.nivel && meta.nivel !== g.nivel) || numeroDoRecorde(g.teste, g) < meta.alvo) return;
  const historico = await metaDeAgoraNoHistorico(ctx.userId, meta);
  if (historico.diaBatida) return;
  const campo = ehDeDigitar(g.teste) ? "ppm" : "acertos";
  const primeiro = await db.academiaResultado.findFirst({
    where: {
      userId: ctx.userId, teste: g.teste, valendo: true, ...(meta.nivel ? { nivel: meta.nivel } : {}),
      createdAt: { gte: meta.createdAt }, [campo]: { gte: meta.alvo },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, dia: true, createdAt: true },
  });
  if (!primeiro) return;
  const diaBatida = primeiro.dia ?? diaDoInstante(primeiro.createdAt);
  const { count } = await db.academiaMetaHistorico.updateMany({ where: { id: historico.id, diaBatida: null }, data: { diaBatida } });
  if (count === 0 || primeiro.id !== g.resultadoId) return;
  await gravarAcontecimento({
    tenantId: ctx.tenantId, userId: ctx.userId, tipo: "meta", chave: chaveDaMeta(historico.id), codigo: g.teste, nivel: meta.nivel,
    valor: metaEmTexto({ teste: g.teste, nivel: ehNivel(meta.nivel) ? meta.nivel : null, alvo: meta.alvo }), dia: diaDoInstante(agora),
  });
}

// ─── A tela ──────────────────────────────────────────────────────────────────

const HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** O Feed de quem olha, do mais novo para o mais antigo, agrupado por dia; `tipo` filtra. */
export async function feedParaTela(ctx: Quem, tipo: TipoDoFeed | null, agora: Date = new Date()): Promise<FeedNaTela> {
  const [aparece, fora, pode, paraVoce, sequencia] = await Promise.all([
    apareceNoRanking(ctx), foraDoRanking(ctx.tenantId), podeMandarParabens(ctx), parabensParaVoce(ctx, agora), sequenciaDaPessoa(ctx, agora),
  ]);
  const extras = { paraVoce: paraVoce.itens, parabensNoMes: paraVoce.noMes, sequencia: sequencia.atual };
  const db = getPrisma();
  const semContagem = Object.fromEntries(TIPOS_DO_FEED.map((t) => [t, 0])) as Record<TipoDoFeed, number>;
  try {
    const onde = {
      tenantId: ctx.tenantId,
      noFeed: true,
      createdAt: { gte: new Date(agora.getTime() - DIAS_DO_FEED * 86_400_000) },
      user: { active: true },
      // Fora do ranking: só os próprios itens. Dentro: todos, menos quem saiu do ranking.
      userId: aparece ? { notIn: [...fora] } : ctx.userId,
    };
    const [linhas, porTipo] = await Promise.all([
      db.academiaAcontecimento.findMany({
        where: { ...onde, tipo: tipo ? tipo : { in: [...TIPOS_DO_FEED] } },
        select: { id: true, userId: true, tipo: true, codigo: true, valor: true, dia: true, createdAt: true, user: { select: { name: true, photoUrl: true } } },
        orderBy: { createdAt: "desc" },
        take: ITENS_DO_FEED,
      }),
      // A contagem de cada aba (MEL-1143): o mesmo recorte, sem o tipo, pelo mesmo índice.
      db.academiaAcontecimento.groupBy({ by: ["tipo"], where: { ...onde, tipo: { in: [...TIPOS_DO_FEED] } }, _count: { _all: true } }),
    ]);
    const porAba = { ...semContagem };
    for (const c of porTipo) if (ehTipoDoFeed(c.tipo)) porAba[c.tipo] = c._count._all;
    const ids = linhas.map((l) => l.id);
    const [contagens, meus, dados] = ids.length
      ? await Promise.all([
          db.academiaParabensDoFeed.groupBy({ by: ["acontecimentoId"], where: { acontecimentoId: { in: ids } }, _count: { _all: true } }),
          db.academiaParabensDoFeed.findMany({ where: { deUserId: ctx.userId, acontecimentoId: { in: ids } }, select: { acontecimentoId: true } }),
          // As fotos no pé do cartão (MEL-1073): os últimos que deram, até 3 por item.
          db.academiaParabensDoFeed.findMany({
            where: { acontecimentoId: { in: ids } },
            orderBy: { createdAt: "desc" },
            take: ids.length * 3 + 50,
            select: { acontecimentoId: true, deUserId: true, de: { select: { name: true, photoUrl: true } } },
          }),
        ])
      : [[], [], []];
    const porItem = new Map(contagens.map((c) => [c.acontecimentoId, c._count._all]));
    const dei = new Set(meus.map((m) => m.acontecimentoId));
    const quemDeu = new Map<string, ItemDoFeed["quemDeu"]>();
    for (const p of dados) {
      const lista = quemDeu.get(p.acontecimentoId) ?? [];
      if (lista.length < 3) lista.push({ id: p.deUserId, nome: p.de.name ?? "—", fotoUrl: p.de.photoUrl ?? null, eu: p.deUserId === ctx.userId });
      quemDeu.set(p.acontecimentoId, lista);
    }
    const itens: ItemDoFeed[] = linhas.flatMap((l) => {
      if (!ehTipoDoFeed(l.tipo)) return [];
      const frase = fraseDoAcontecimento({ tipo: l.tipo, codigo: l.codigo, valor: l.valor });
      return [{
        id: l.id, userId: l.userId, nome: l.user.name ?? "—", fotoUrl: l.user.photoUrl ?? null, eu: l.userId === ctx.userId,
        tipo: l.tipo, ...frase, raridade: l.tipo === "conquista" ? (conquistaPorCodigo(l.codigo)?.raridade ?? null) : null,
        dia: l.dia, hora: HORA.format(l.createdAt), parabens: porItem.get(l.id) ?? 0, dei: dei.has(l.id),
        descricao: descricaoDoAcontecimento({ tipo: l.tipo, codigo: l.codigo }), quemDeu: quemDeu.get(l.id) ?? [],
      }];
    });
    return { dias: agruparPorDia(itens, diaDoInstante(agora)), podeMandar: pode && aparece, foraDoRanking: !aparece, indisponivel: false, contagens: porAba, ...extras };
  } catch (e) {
    if (isPrismaMissingTableError(e)) return { dias: [], podeMandar: false, foraDoRanking: !aparece, indisponivel: true, contagens: semContagem, ...extras };
    throw e;
  }
}

// ─── Parabéns por item ───────────────────────────────────────────────────────

/**
 * "Parabéns" num item do Feed: um por pessoa e item. Avisa quem recebe no
 * sino (o mesmo tipo do ranking, ACADEMIA_PARABENS), com o link para o Feed.
 */
export async function mandarParabensNoFeed(ctx: Quem, raw: unknown): Promise<{ ok: true } | { erro: string }> {
  const { acontecimentoId } = (raw ?? {}) as { acontecimentoId?: unknown };
  if (typeof acontecimentoId !== "string" || !acontecimentoId || acontecimentoId.length > 64) return { erro: "Não deu para mandar os parabéns. Recarregue a página." };
  if (!(await podeMandarParabens(ctx))) return { erro: "Para mandar parabéns, ligue “Aparecer no ranking” (e faça os testes no seu escritório)." };
  const db = getPrisma();
  try {
    const [item, de, fora] = await Promise.all([
      db.academiaAcontecimento.findFirst({
        where: { id: acontecimentoId, tenantId: ctx.tenantId, noFeed: true, tipo: { in: [...TIPOS_DO_FEED] } },
        select: { id: true, userId: true, tipo: true, codigo: true, valor: true, user: { select: { active: true } } },
      }),
      db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }),
      foraDoRanking(ctx.tenantId),
    ]);
    if (!item || !ehTipoDoFeed(item.tipo) || !item.user.active || fora.has(item.userId)) return { erro: "Este item não está mais no Feed." };
    if (item.userId === ctx.userId) return { erro: "Os parabéns são para os colegas." };
    try {
      await db.academiaParabensDoFeed.create({
        data: { tenantId: ctx.tenantId, acontecimentoId: item.id, deUserId: ctx.userId, paraUserId: item.userId, mes: mesDoInstante() },
        select: { id: true },
      });
    } catch (e) {
      if (isPrismaUniqueError(e)) return { erro: "Você já deu parabéns por este item." };
      throw e;
    }
    // O aviso não pode desfazer os parabéns: se o sino falhar, fica no log.
    try {
      await notifyUser(item.userId, {
        tenantId: ctx.tenantId,
        type: "ACADEMIA_PARABENS",
        message: `${de?.name ?? "Um colega"} deu parabéns por ${oQueNoAviso({ tipo: item.tipo, codigo: item.codigo, valor: item.valor })} na Academia.`,
        actorUserId: ctx.userId,
        // Só o id (sem `entityType`, que é empresa ou pessoa): é ele que leva o aviso ao Feed (`linkDaNotificacao`).
        entityId: item.id,
      });
    } catch (err) {
      console.error("[academia] aviso dos parabéns do Feed", err);
    }
    return { ok: true };
  } catch (e) {
    if (isPrismaMissingTableError(e)) return { erro: "O Feed ainda não está disponível." };
    throw e;
  }
}

/**
 * A coluna "Para você" do Feed (04/12/2026, Ajustes Gerais 2, ponto 15,
 * MEL-1073): os parabéns que quem olha recebeu nos últimos 30 dias — pelo que
 * fez no Feed (conquista, meta, recorde) e pelo lugar no ranking ou na
 * evolução —, um por item, com quem deu, do mais novo para o mais antigo.
 * Também a contagem do mês. Sem as tabelas (deploy antes da migration), vazia.
 */
async function parabensParaVoce(ctx: Pick<Quem, "tenantId" | "userId">, agora: Date): Promise<{ itens: ParabensParaVoce[]; noMes: number }> {
  const db = getPrisma();
  const desde = new Date(agora.getTime() - DIAS_DO_FEED * 86_400_000);
  const mes = mesDoInstante(agora);
  const hoje = diaDoInstante(agora);
  const vazio = <T,>(p: Promise<T[]>) => p.catch((e: unknown) => { if (isPrismaMissingTableError(e)) return [] as T[]; throw e; });
  const [doFeed, doRanking] = await Promise.all([
    vazio(db.academiaParabensDoFeed.findMany({
      where: { tenantId: ctx.tenantId, paraUserId: ctx.userId, createdAt: { gte: desde } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { acontecimentoId: true, mes: true, createdAt: true, de: { select: { name: true } }, acontecimento: { select: { tipo: true, codigo: true, valor: true } } },
    })),
    vazio(db.academiaParabens.findMany({
      where: { tenantId: ctx.tenantId, paraUserId: ctx.userId, createdAt: { gte: desde } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { mes: true, tipo: true, createdAt: true, de: { select: { name: true } } },
    })),
  ]);
  type Grupo = { id: string; nomes: string[]; peloQue: string; em: Date };
  const grupos = new Map<string, Grupo>();
  const juntar = (id: string, nome: string, peloQue: string, em: Date) => {
    const g = grupos.get(id) ?? { id, nomes: [], peloQue, em };
    if (!g.nomes.includes(nome)) g.nomes.push(nome);
    if (em > g.em) g.em = em;
    grupos.set(id, g);
  };
  for (const p of doFeed) {
    if (!ehTipoDoFeed(p.acontecimento.tipo)) continue;
    juntar(`feed:${p.acontecimentoId}`, p.de.name ?? "Alguém", peloAcontecimento({ tipo: p.acontecimento.tipo, codigo: p.acontecimento.codigo, valor: p.acontecimento.valor }), p.createdAt);
  }
  for (const p of doRanking) {
    const doQue = p.tipo === CATEGORIA_DA_EVOLUCAO ? "pela evolução" : `pelo ranking de ${ehTeste(p.tipo) ? ROTULO_CURTO_DO_TESTE[p.tipo] : p.tipo}`;
    juntar(`ranking:${p.mes}:${p.tipo}`, p.de.name ?? "Alguém", `${doQue} de ${nomeDoMes(p.mes)}`, p.createdAt);
  }
  const itens = [...grupos.values()]
    .sort((a, b) => b.em.getTime() - a.em.getTime())
    .slice(0, 5)
    .map((g): ParabensParaVoce => {
      const dia = diaDoInstante(g.em);
      return { id: g.id, ...quemDeuEmTexto(g.nomes), peloQue: g.peloQue, quando: dia === hoje || rotuloDoDia(dia, hoje) === "Ontem" ? `${rotuloDoDia(dia, hoje)}, ${HORA.format(g.em)}` : rotuloDoDia(dia, hoje) };
    });
  const noMes = doFeed.filter((p) => p.mes === mes).length + doRanking.filter((p) => p.mes === mes).length;
  return { itens, noMes };
}
