import type { CSSProperties } from "react";

/**
 * A grade dos cartões de número sem corte (16/12/2026, MEL-1380, proposta B do
 * canvas "Cartão de número sem corte"). Antes a grade tinha colunas fixas por
 * quantidade de itens e o valor cortava com "…" quando não cabia: "R$ 48.561,…"
 * no Custo total dos Indicadores do DP numa janela de 830 px.
 *
 * Agora a coluna tem a largura mínima do maior valor da fileira, e a grade põe
 * quantas couberem (`auto-fit`). Se três não cabem, passa a duas, ou a uma. O
 * valor fica sempre do mesmo tamanho e numa linha só. No celular a grade tem
 * uma coluna e o cartão vira linha (`forma="linha"` no `MetricCard`).
 *
 * A conta: caracteres do maior valor × largura de um algarismo (0,62 do
 * tamanho da letra, folga sobre o Space Grotesk em `tnum`) × o tamanho do
 * valor naquela largura de tela, mais o respiro do cartão. O tamanho vem dos
 * mesmos tokens do `MetricCard` (`--fs-title` até `2xl`, `--fs-metric` depois,
 * `--fs-card-title` no compacto), em `--fs-valor`.
 */
export const LARGURA_DO_ALGARISMO = 0.62;

export function gradeDosTotais(valores: string[], compacta = false): { className: string; style: CSSProperties } {
  const maior = Math.max(1, ...valores.map((v) => v.length));
  const base = compacta ? "8.5rem" : "10rem";
  const minimo = `max(${base}, calc(${maior} * ${LARGURA_DO_ALGARISMO} * var(--fs-valor) + 2.25rem))`;
  const tamanho = compacta ? "sm:[--fs-valor:var(--fs-card-title)]" : "sm:[--fs-valor:var(--fs-title)] 2xl:[--fs-valor:var(--fs-metric)]";
  return {
    className: `grid grid-cols-1 sm:grid-cols-[var(--colunas-dos-totais)] ${tamanho} ${compacta ? "gap-2 sm:gap-3" : "gap-2 sm:gap-4"}`,
    style: { "--colunas-dos-totais": `repeat(auto-fit, minmax(min(100%, ${minimo}), 1fr))` } as CSSProperties,
  };
}
