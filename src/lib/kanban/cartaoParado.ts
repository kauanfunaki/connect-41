// Quando o cartão do Kanban diz que está parado (06/12/2026, MEL-1134,
// alternativa B do cartão escolhida pelo Kauan).
//
// Antes, todo cartão trazia os dias na coluna como "57d", sem rótulo, na mesma
// linha do prazo, da prioridade e das etiquetas — e ninguém sabia o que era. A
// idade só interessa quando pede atenção: a partir de 14 dias o cartão ganha o
// aviso "N dias parada" (hoje texto âmbar com relógio, na última linha);
// abaixo disso, nada. Na coluna de conclusão o
// cartão não está parado, está pronto: lá o selo nunca aparece.

/** A partir de quantos dias na mesma coluna o cartão é "parado". */
export const DIAS_PARA_CARTAO_PARADO = 14;

/** Os dias que o selo mostra, ou `null` quando o cartão não está parado. */
export function diasParado(diasNaColuna: number | undefined | null, colunaDeConclusao = false): number | null {
  if (colunaDeConclusao || diasNaColuna == null || !Number.isFinite(diasNaColuna)) return null;
  return diasNaColuna >= DIAS_PARA_CARTAO_PARADO ? Math.floor(diasNaColuna) : null;
}

/**
 * "1 dia parada", "57 dias parada" — a tarefa é feminina. Desde 07/12/2026
 * (Notion 07/12, ponto 31, tema 10A) o número vem primeiro: o texto fica na
 * última linha do cartão, sem fundo, e o olho pega os dias antes da palavra.
 */
export function textoDoParado(dias: number): string {
  return `${dias} ${dias === 1 ? "dia" : "dias"} parada`;
}
