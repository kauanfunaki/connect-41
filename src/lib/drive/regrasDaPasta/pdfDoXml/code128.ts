// O código de barras da chave de acesso no DANFE e no DACTE: Code 128, conjunto
// C (dois dígitos por símbolo), como pede o manual (17/12/2026, FUN-1420). Puro.

/** As larguras das barras e dos espaços de cada símbolo, de 0 a 105. */
const SIMBOLOS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 " +
  "223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 " +
  "132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 " +
  "121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 " +
  "421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232"
).split(" ");
const COMECO_C = 105;
const FIM = "2331112";

/** As larguras, em módulos, alternando barra e espaço a partir da primeira barra. */
export function barrasDoCode128C(digitos: string): number[] {
  if (!/^(\d{2})+$/.test(digitos)) throw new Error("O código de barras pede uma quantidade par de dígitos.");
  const valores = digitos.match(/\d{2}/g)!.map(Number);
  const conferencia = valores.reduce((soma, v, i) => soma + v * (i + 1), COMECO_C) % 103;
  return [COMECO_C, ...valores, conferencia].map((v) => SIMBOLOS[v]).concat(FIM).join("").split("").map(Number);
}
