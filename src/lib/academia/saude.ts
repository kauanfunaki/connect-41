// A saúde do banco da Academia (Ajustes Gerais 7B, MEL-971, 02/12/2026 —
// alternativa A "Painel de saúde" da Administração): quantos textos e questões
// ativos há em cada nível, o que está abaixo do mínimo, e quantas vezes cada
// texto ou questão saiu nas rodadas. Puro, sem banco.

import { NIVEIS, QUESTOES_POR_RODADA, ROTULO_DO_NIVEL, type Nivel } from "./regras";

/**
 * O mínimo de textos de digitação ativos por nível (regra nova da 7B). Quem
 * faz o valendo todo dia de trabalho num nível faz ~21 rodadas no mês: com 10
 * textos, cada um volta umas duas vezes no mês para a mesma pessoa. Abaixo
 * disso, decorar o texto começa a contar mais que digitar.
 */
export const MINIMO_DE_TEXTOS_POR_NIVEL = 10;

/**
 * O mínimo de questões de lógica ativas por nível (regra nova da 7B): duas
 * rodadas inteiras sem repetir questão. Com menos de `QUESTOES_POR_RODADA`, a
 * rodada nem sai completa.
 */
export const MINIMO_DE_QUESTOES_POR_NIVEL = 2 * QUESTOES_POR_RODADA;

export type Banco = "textos" | "questoes";
export const MINIMO_DO_BANCO: Record<Banco, number> = { textos: MINIMO_DE_TEXTOS_POR_NIVEL, questoes: MINIMO_DE_QUESTOES_POR_NIVEL };
export const ROTULO_DO_BANCO: Record<Banco, string> = { textos: "Textos", questoes: "Questões" };

export type AtivosPorNivel = Record<Nivel, number>;

/** Quantos ativos há em cada nível. */
export function ativosPorNivel(itens: readonly { nivel: Nivel; ativo: boolean }[]): AtivosPorNivel {
  const contagem: AtivosPorNivel = { facil: 0, medio: 0, dificil: 0 };
  for (const i of itens) if (i.ativo) contagem[i.nivel]++;
  return contagem;
}

export const totalDeAtivos = (c: AtivosPorNivel) => NIVEIS.reduce((s, n) => s + c[n], 0);

/** "Fácil 8 · Médio 9 · Difícil 5". */
export const ativosEmTexto = (c: AtivosPorNivel) => NIVEIS.map((n) => `${ROTULO_DO_NIVEL[n]} ${c[n]}`).join(" · ");

export type FaltaNoBanco = { banco: Banco; nivel: Nivel; ativos: number; minimo: number };

/** Os níveis abaixo do mínimo, primeiro os textos, do Fácil ao Difícil. */
export function faltaCadastrar(ativos: Record<Banco, AtivosPorNivel>): FaltaNoBanco[] {
  return (["textos", "questoes"] as const).flatMap((banco) =>
    NIVEIS.flatMap((nivel) => (ativos[banco][nivel] < MINIMO_DO_BANCO[banco] ? [{ banco, nivel, ativos: ativos[banco][nivel], minimo: MINIMO_DO_BANCO[banco] }] : [])),
  );
}

/** "Textos Difícil". */
export const faltaEmTexto = (f: FaltaNoBanco) => `${ROTULO_DO_BANCO[f.banco]} ${ROTULO_DO_NIVEL[f.nivel]}`;

/** "5 de 10 no mínimo". */
export const faltaEmDetalhe = (f: FaltaNoBanco) => `${f.ativos} de ${f.minimo} no mínimo`;

// ─── Uso nas rodadas ─────────────────────────────────────────────────────────

/**
 * Uma linha da contagem do banco (`usoDosTextos`/`usoDasQuestoes`): o MySQL
 * devolve COUNT como BigInt e AVG como Decimal — aqui viram número.
 */
export type LinhaDoUso = { id: string | null; sorteado: bigint | number | string; media?: unknown };

/** O uso por id: quantas vezes saiu e, no texto, o PPM médio de quem terminou. */
export function usoPorId(linhas: readonly LinhaDoUso[]): Map<string, { sorteado: number; mediaPpm: number | null }> {
  const uso = new Map<string, { sorteado: number; mediaPpm: number | null }>();
  for (const l of linhas) {
    if (!l.id) continue;
    const media = l.media === null || l.media === undefined ? null : Number(l.media);
    uso.set(l.id, { sorteado: Number(l.sorteado), mediaPpm: media !== null && Number.isFinite(media) ? media : null });
  }
  return uso;
}

/** "19×", ou "—" quando nunca saiu. */
export const sorteadoEmTexto = (n: number) => (n > 0 ? `${n}×` : "—");

/** "67 PPM", ou "—" sem rodada terminada. */
export const mediaEmTexto = (ppm: number | null) => (ppm === null ? "—" : `${Math.round(ppm)} PPM`);

/** Como o banco se chama na tela: "questão"/"questões", no feminino. */
export type NomeDoBanco = { um: string; varios: string; feminino: boolean };

/** "24 ativas de 26" e, abaixo do mínimo, "faltam 6 para o mínimo de 20". */
export function resumoDoNivel(total: number, ativos: number, minimo: number, nome: NomeDoBanco): { texto: string; abaixo: boolean } {
  const ativo = nome.feminino ? (ativos === 1 ? "ativa" : "ativas") : ativos === 1 ? "ativo" : "ativos";
  if (total === 0) return { texto: nome.feminino ? "Nenhuma ainda" : "Nenhum ainda", abaixo: minimo > 0 };
  const base = ativos === total ? `${ativos} ${ativo}` : `${ativos} ${ativo} de ${total}`;
  return ativos < minimo ? { texto: `${base} · faltam ${minimo - ativos} para o mínimo de ${minimo}`, abaixo: true } : { texto: base, abaixo: false };
}
