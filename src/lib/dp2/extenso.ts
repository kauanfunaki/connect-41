// Valor em reais por extenso (17/12/2026, FUN-1276), para os recibos e termos
// que a pessoa assina. Vai até 999.999.999,99.
//
// Puro, sem banco.

const UNIDADES = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ateMil(n: number): string {
  if (n === 100) return "cem";
  const partes: string[] = [];
  if (n >= 100) partes.push(CENTENAS[Math.floor(n / 100)]);
  const resto = n % 100;
  if (resto > 0 && resto < 20) partes.push(UNIDADES[resto]);
  else if (resto >= 20) {
    partes.push(DEZENAS[Math.floor(resto / 10)]);
    if (resto % 10) partes.push(UNIDADES[resto % 10]);
  }
  return partes.join(" e ");
}

export function inteiroPorExtenso(n: number): string {
  if (n === 0) return "zero";
  const grupos: { valor: number; texto: string }[] = [];
  const milhoes = Math.floor(n / 1_000_000);
  const milhares = Math.floor((n % 1_000_000) / 1000);
  const unidades = n % 1000;
  if (milhoes) grupos.push({ valor: milhoes, texto: `${ateMil(milhoes)} ${milhoes === 1 ? "milhão" : "milhões"}` });
  if (milhares) grupos.push({ valor: milhares, texto: milhares === 1 ? "mil" : `${ateMil(milhares)} mil` });
  if (unidades) grupos.push({ valor: unidades, texto: ateMil(unidades) });
  return grupos.reduce((texto, g, i) => {
    if (i === 0) return g.texto;
    // O último grupo leva "e" quando tem até cem ou é centena redonda: "mil e duzentos", "mil duzentos e trinta".
    const ligaComE = i === grupos.length - 1 && (g.valor <= 100 || g.valor % 100 === 0);
    return `${texto}${ligaComE ? " e " : " "}${g.texto}`;
  }, "");
}

/** 1234.5 → "mil duzentos e trinta e quatro reais e cinquenta centavos". */
export function reaisPorExtenso(valor: number): string {
  const centavosTotais = Math.round(Math.abs(valor) * 100);
  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const partes: string[] = [];
  if (reais > 0 || centavos === 0) {
    const de = reais >= 1_000_000 && reais % 1_000_000 === 0 ? " de" : "";
    partes.push(`${inteiroPorExtenso(reais)}${de} ${reais === 1 ? "real" : "reais"}`);
  }
  if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`);
  return partes.join(" e ");
}
