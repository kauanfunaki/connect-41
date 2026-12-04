// O Feed da Academia (Ajustes Gerais 7C, FUN-972, 02/12/2026 — alternativa A
// "Linha do tempo por dia", escolhida pelo Kauan; decisão 16: conquistas,
// metas batidas e recordes dos colegas, com Parabéns em cada item e sem
// comentários). Puro: as chaves, os textos de cada linha e o agrupamento por
// dia. Quem lê e grava é `feedServidor.ts`.

import { diaPorExtenso } from "@/lib/auditoria/dias";
import { somarDias } from "@/lib/datas/calendario";
import { conquistaPorCodigo } from "./conquistas";
import { ROTULO_DO_NIVEL, ROTULO_DO_TESTE, ehDeDigitar, type Nivel, type Teste } from "./regras";

/** Os tipos de acontecimento do Feed, na ordem do filtro. */
export const TIPOS_DO_FEED = ["conquista", "meta", "recorde"] as const;
export type TipoDoFeed = (typeof TIPOS_DO_FEED)[number];
export const ehTipoDoFeed = (v: unknown): v is TipoDoFeed => typeof v === "string" && (TIPOS_DO_FEED as readonly string[]).includes(v);
/** O rótulo no filtro. */
export const ROTULO_DO_TIPO: Record<TipoDoFeed, string> = { conquista: "Conquistas", meta: "Metas batidas", recorde: "Recordes" };

/**
 * A marca de que as conquistas que a pessoa já tinha foram semeadas (tipo
 * "marca", nunca vai ao Feed). Antes dela, o que a pessoa tem entra "antes do
 * Feed"; depois, cada conquista nova é um item.
 */
export const TIPO_DA_MARCA = "marca";
export const CHAVE_DA_MARCA = "marca:conquistas-semeadas";

/** Quantos dias para trás o Feed mostra, e o teto de itens. */
export const DIAS_DO_FEED = 30;
export const ITENS_DO_FEED = 150;

// ─── Chaves (únicas por pessoa) ──────────────────────────────────────────────

export const chaveDaConquista = (codigo: string) => `conquista:${codigo}`;
export const chaveDaMeta = (historicoId: string) => `meta:${historicoId}`;
export const chaveDoRecorde = (teste: Teste, nivel: Nivel, numero: number) => `recorde:${teste}:${nivel}:${numero}`;

// ─── Recorde pessoal ─────────────────────────────────────────────────────────

/** O número do recorde: PPM na digitação e nos números, acertos na lógica e nos atalhos (o da meta). */
export const numeroDoRecorde = (teste: Teste, r: { ppm: number | null; acertos: number | null }) => (ehDeDigitar(teste) ? (r.ppm ?? 0) : (r.acertos ?? 0));

/**
 * O resultado é recorde pessoal no teste e no nível: passa o melhor valendo
 * de antes. O primeiro resultado do nível não é recorde (não havia o que
 * bater), e zero nunca é.
 */
export function ehRecorde(anterior: number | null, novo: number): boolean {
  return anterior !== null && novo > 0 && novo > anterior;
}

const unidade = (teste: Teste, n: number) => (ehDeDigitar(teste) ? "PPM" : n === 1 ? "acerto" : "acertos");

/** "62 PPM em Digitação, nível Médio (antes 58)". */
export function textoDoRecorde(teste: Teste, nivel: Nivel, numero: number, anterior: number): string {
  return `${numero} ${unidade(teste, numero)} em ${ROTULO_DO_TESTE[teste]}, nível ${ROTULO_DO_NIVEL[nivel]} (antes ${anterior})`;
}

// ─── A linha do Feed ─────────────────────────────────────────────────────────

/** O acontecimento como a linha mostra: o que a pessoa fez e o destaque. */
export function fraseDoAcontecimento(a: { tipo: TipoDoFeed; codigo: string; valor: string }): { acao: string; destaque: string } {
  if (a.tipo === "conquista") return { acao: "ganhou a conquista", destaque: conquistaPorCodigo(a.codigo)?.titulo ?? a.valor };
  if (a.tipo === "meta") return { acao: "bateu a meta", destaque: a.valor };
  return { acao: "bateu o recorde pessoal:", destaque: a.valor };
}

/**
 * A linha de baixo do título no cartão do Feed (04/12/2026, MEL-1073): na
 * conquista, o que ela pede ("Chegou a 90 PPM na digitação."); na meta e no
 * recorde, nada a mais — o título já diz o número.
 */
export function descricaoDoAcontecimento(a: { tipo: TipoDoFeed; codigo: string }): string | null {
  return a.tipo === "conquista" ? conquistaPorCodigo(a.codigo)?.descricao ?? null : null;
}

/** "pela conquista Velocista", "pela meta 60 PPM em Digitação", "pelo recorde de 64 PPM em Digitação". */
export function peloAcontecimento(a: { tipo: TipoDoFeed; codigo: string; valor: string }): string {
  return oQueNoAviso(a).replace(/^a /, "pela ").replace(/^o /, "pelo ");
}

/** "Paulo Lima", "Paulo Lima e Ana Ribeiro", "Paulo Lima, Ana Ribeiro e mais 2" — e o verbo. */
export function quemDeuEmTexto(nomes: readonly string[]): { quem: string; verbo: "te deu" | "te deram" } {
  const [a, b] = nomes;
  const resto = nomes.length - 2;
  const quem = nomes.length <= 1 ? a ?? "" : resto > 0 ? `${a}, ${b} e mais ${resto}` : `${a} e ${b}`;
  return { quem, verbo: nomes.length === 1 ? "te deu" : "te deram" };
}

/** O que vai no aviso do sino: "a conquista Velocista", "a meta 60 PPM em Digitação". */
export function oQueNoAviso(a: { tipo: TipoDoFeed; codigo: string; valor: string }): string {
  const { destaque } = fraseDoAcontecimento(a);
  if (a.tipo === "conquista") return `a conquista ${destaque}`;
  if (a.tipo === "meta") return `a meta ${destaque}`;
  return `o recorde de ${destaque}`;
}

// ─── Por dia ─────────────────────────────────────────────────────────────────

/** "Hoje", "Ontem" ou "terça, 1 de dezembro" (com o ano, quando não é o de hoje). */
export function rotuloDoDia(dia: string, hoje: string): string {
  if (dia === hoje) return "Hoje";
  if (dia === somarDias(hoje, -1)) return "Ontem";
  return diaPorExtenso(dia, hoje).replace(/^./, (c) => c.toUpperCase());
}

export type DiaDoFeed<T> = { dia: string; rotulo: string; itens: T[] };

/**
 * Agrupa os itens por dia, do dia mais recente para o mais antigo; dentro do
 * dia, a ordem em que vieram (o servidor manda do mais novo para o mais
 * antigo). Funciona com os itens em qualquer ordem de dia.
 */
export function agruparPorDia<T extends { dia: string }>(itens: readonly T[], hoje: string): DiaDoFeed<T>[] {
  const porDia = new Map<string, T[]>();
  for (const i of itens) {
    const lista = porDia.get(i.dia) ?? [];
    lista.push(i);
    porDia.set(i.dia, lista);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([dia, lista]) => ({ dia, rotulo: rotuloDoDia(dia, hoje), itens: lista }));
}
