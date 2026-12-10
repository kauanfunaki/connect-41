// A nota na grade do ciclo de avaliação (09/12/2026, MEL-1280, D-AVA-1/2).
// Puro, sem banco: a grade (cliente) mostra a média ao vivo com a mesma conta
// que a action grava.

import { formatarNumero } from "@/lib/format";

/** A escala do ciclo: de 0 a 10 (a de sempre; o banco guarda duas casas). */
export const NOTA_MINIMA = 0;
export const NOTA_MAXIMA = 10;

/**
 * A nota digitada: `null` = célula vazia (tira a nota); `undefined` = fora da
 * escala ou não é número. Aceita vírgula ("7,5"). Sem expressão regular: é
 * entrada de quem usa a tela.
 */
export function lerNotaDaGrade(valor: string): number | null | undefined {
  const texto = valor.trim().replace(",", ".");
  if (texto === "") return null;
  const n = Number(texto);
  if (!Number.isFinite(n) || n < NOTA_MINIMA || n > NOTA_MAXIMA) return undefined;
  return Math.round(n * 100) / 100;
}

/** A média simples das notas dadas, com duas casas; sem nota, `null`. */
export function mediaDasNotas(notas: readonly number[]): number | null {
  if (notas.length === 0) return null;
  return Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 100) / 100;
}

/** "8,25", "7,5"; sem nota, "Sem nota". */
export function textoDaMedia(media: number | null): string {
  return media === null ? "Sem nota" : formatarNumero(media, 2);
}
