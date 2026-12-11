// O campo de quantidade do lançamento que segue a rubrica (09/12/2026,
// MEL-1280, escolha EV4): "Horas" aceita 10:30 (dez horas e meia), "Dias" e
// "%" aceitam o número. A ação do lançamento lê o número decimal ("10,5"),
// então as horas viram decimal aqui. Puro, sem banco.

export type UnidadeDoLancamento = "horas" | "dias" | "%" | null;

/** O rótulo do campo pela unidade da rubrica; sem unidade, a rubrica é lançada por valor. */
export function rotuloDaQuantidade(unidade: UnidadeDoLancamento): string {
  return unidade === "horas" ? "Horas" : unidade === "dias" ? "Dias" : unidade === "%" ? "%" : "Valor";
}

/** O exemplo que vai no campo. */
export function exemploDaQuantidade(unidade: UnidadeDoLancamento): string {
  return unidade === "horas" ? "10:30" : unidade === "dias" ? "2" : unidade === "%" ? "20" : "0,00";
}

/**
 * As horas digitadas como o DP escreve ("10:30", "10h30", "10,5") no decimal
 * que a ação lê ("10,5"). O que não tem dois-pontos nem "h" passa como veio,
 * para a ação recusar o ilegível com a mensagem dela.
 */
export function horasEmDecimal(bruto: string): string {
  const s = bruto.trim().toLowerCase();
  const separador = s.includes(":") ? ":" : s.includes("h") ? "h" : null;
  if (!separador) return bruto.trim();
  const [h, m = ""] = s.split(separador);
  const horas = Number(h);
  const minutos = m === "" ? 0 : Number(m);
  if (!Number.isInteger(horas) || horas < 0 || !Number.isInteger(minutos) || minutos < 0 || minutos > 59) return bruto.trim();
  const decimal = Math.round((horas + minutos / 60) * 10000) / 10000;
  return String(decimal).replace(".", ",");
}
