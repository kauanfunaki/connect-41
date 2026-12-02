// A meta pessoal no banco (Academia, Fase 2, 11/11/2026). A regra mora em
// `metas.ts`; aqui se lê, confere e grava. A meta é da própria pessoa, como a
// preferência do ranking: ninguém mais vê.

import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import type { AuthContext } from "@/lib/auth/context";
import { somarDias } from "@/lib/datas/calendario";
import { metaSchema } from "./metaEsquema";
import { PRAZO_MAXIMO_DIAS, metaEmTexto, prazoValido, progressoDaMeta } from "./metas";
import { diaDoInstante, ehNivel, ehTeste, mesDoInstante } from "./regras";
import type { MetaNaTela } from "./tipos";

type Quem = Pick<AuthContext, "userId" | "tenantId" | "homeTenantId" | "subscriptionReadOnly">;

/** A meta de quem olha, com o progresso (o melhor valendo desde que ela foi definida). */
export async function metaDaPessoa(ctx: Pick<Quem, "userId">, agora: Date = new Date()): Promise<MetaNaTela | null> {
  const db = getPrisma();
  const meta = await db.academiaMeta.findUnique({ where: { userId: ctx.userId }, select: { teste: true, nivel: true, alvo: true, prazo: true, createdAt: true } });
  if (!meta || !ehTeste(meta.teste)) return null;
  const nivel = ehNivel(meta.nivel) ? meta.nivel : null;
  const resultados = await db.academiaResultado.findMany({
    where: {
      userId: ctx.userId, teste: meta.teste, valendo: true,
      // O índice (userId, teste, mes) faz o recorte; o `createdAt` acerta o dia.
      mes: { gte: mesDoInstante(meta.createdAt) },
      createdAt: { gte: meta.createdAt },
      ...(nivel ? { nivel } : {}),
    },
    select: { ppm: true, acertos: true },
    take: 2000,
  });
  const dados = { teste: meta.teste, nivel, alvo: meta.alvo, prazo: meta.prazo };
  return { ...dados, texto: metaEmTexto(dados), progresso: progressoDaMeta(dados, resultados, diaDoInstante(agora)) };
}

/** Grava (ou troca) a meta de quem pede. */
export async function gravarMeta(ctx: Quem, raw: unknown): Promise<{ ok: true } | { erro: string }> {
  if (ctx.subscriptionReadOnly) return { erro: "O escritório está em modo somente leitura." };
  const parsed = metaSchema.safeParse(raw);
  if (!parsed.success) return { erro: parsed.error.issues[0].message };
  const hoje = diaDoInstante();
  if (!prazoValido(parsed.data.prazo, hoje, somarDias(hoje, PRAZO_MAXIMO_DIAS))) return { erro: "Escolha um prazo de hoje até um ano à frente." };
  const dados = { teste: parsed.data.teste, nivel: parsed.data.nivel, alvo: parsed.data.alvo, prazo: parsed.data.prazo };
  // Trocar a meta recomeça a contagem: o progresso é desde a meta nova.
  const meta = await getPrisma().academiaMeta.upsert({
    where: { userId: ctx.userId },
    create: { tenantId: ctx.homeTenantId, userId: ctx.userId, ...dados },
    update: { ...dados, createdAt: new Date() },
    select: { tenantId: true, teste: true, nivel: true, alvo: true, prazo: true, createdAt: true },
  });
  await semPerderAMeta(() => abrirNoHistorico(ctx.userId, meta));
  return { ok: true };
}

export async function tirarMeta(ctx: Quem): Promise<{ ok: true } | { erro: string }> {
  if (ctx.subscriptionReadOnly) return { erro: "O escritório está em modo somente leitura." };
  await getPrisma().academiaMeta.deleteMany({ where: { userId: ctx.userId } });
  await semPerderAMeta(() => encerrarAbertas(ctx.userId));
  return { ok: true };
}

// ─── Histórico das metas (Ajustes Gerais 7C, FUN-972) ────────────────────────
//
// A meta de agora segue em `AcademiaMeta` (uma por pessoa, sobrescrita). O
// histórico guarda cada meta definida, com o dia em que foi batida e quando
// foi trocada ou tirada — é dele que sai a conquista "Três metas". As metas de
// antes da 7C entram no histórico quando são batidas (`metaDeAgoraNoHistorico`).

type MetaGravada = { tenantId: string; teste: string; nivel: string | null; alvo: number; prazo: string; createdAt: Date };

/** O histórico é um extra: sem a migration (ou com outro erro), a meta continua gravada. */
async function semPerderAMeta(fazer: () => Promise<unknown>): Promise<void> {
  try {
    await fazer();
  } catch (e) {
    if (!isPrismaMissingTableError(e)) console.error("[academia] histórico da meta", e);
  }
}

const encerrarAbertas = (userId: string, agora: Date = new Date()) =>
  getPrisma().academiaMetaHistorico.updateMany({ where: { userId, encerradaEm: null }, data: { encerradaEm: agora } });

/** Encerra a meta aberta (trocada) e abre a nova no histórico. */
async function abrirNoHistorico(userId: string, meta: MetaGravada) {
  await encerrarAbertas(userId);
  return getPrisma().academiaMetaHistorico.create({
    data: { tenantId: meta.tenantId, userId, teste: meta.teste, nivel: meta.nivel, alvo: meta.alvo, prazo: meta.prazo, definidaEm: meta.createdAt },
    select: { id: true, diaBatida: true },
  });
}

/**
 * A linha do histórico da meta de agora: a aberta, se é a mesma meta (o mesmo
 * instante de definição); senão — meta de antes da 7C —, abre agora.
 */
export async function metaDeAgoraNoHistorico(userId: string, meta: MetaGravada): Promise<{ id: string; diaBatida: string | null }> {
  const aberta = await getPrisma().academiaMetaHistorico.findFirst({
    where: { userId, encerradaEm: null },
    orderBy: { definidaEm: "desc" },
    select: { id: true, diaBatida: true, definidaEm: true },
  });
  if (aberta && aberta.definidaEm.getTime() === meta.createdAt.getTime()) return { id: aberta.id, diaBatida: aberta.diaBatida };
  return abrirNoHistorico(userId, meta);
}

/** As metas da pessoa, na ordem em que foram definidas (para a "Três metas"). */
export async function historicoDasMetas(userId: string): Promise<{ prazo: string; diaBatida: string | null; encerrada: boolean }[]> {
  const linhas = await getPrisma().academiaMetaHistorico.findMany({
    where: { userId },
    orderBy: { definidaEm: "asc" },
    select: { prazo: true, diaBatida: true, encerradaEm: true },
    take: 500,
  });
  return linhas.map((l) => ({ prazo: l.prazo, diaBatida: l.diaBatida, encerrada: l.encerradaEm !== null }));
}
