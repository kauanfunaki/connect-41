// A competência de uma parcela do 13º pela janela de abrir (09/12/2026,
// MEL-1280, escolha 13-1). Puro.

export type Parcela = "DECIMO_1" | "DECIMO_2";

/** A 1ª parcela vai de fevereiro a novembro (Lei 4.749/65: até 30 de novembro). */
export const MESES_DA_PRIMEIRA_PARCELA = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

export const NOME_DO_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "AAAA-MM": a 2ª parcela é sempre dezembro; a 1ª, o mês escolhido, preso entre fevereiro e novembro. */
export function competenciaDoDecimo(parcela: Parcela, ano: number, mes: number): string {
  const m = parcela === "DECIMO_2" ? 12 : Math.min(11, Math.max(2, Math.trunc(mes) || 11));
  return `${ano}-${String(m).padStart(2, "0")}`;
}
