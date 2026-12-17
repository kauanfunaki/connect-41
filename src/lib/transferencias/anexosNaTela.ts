// Os documentos da transferência — o que a tela usa, sem banco (17/12/2026, FUN-1421).

/** Quantos documentos uma transferência guarda. */
export const MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA = 30;

/** O que cabe no pedido de uma vez: o formulário inteiro vai numa requisição de 10 MB. Depois de aberta, cada um vai sozinho. */
export const TOTAL_NO_PEDIDO_MB = 9;

export type AnexoNaTela = {
  id: string;
  nome: string;
  tamanho: number;
  enviadoEm: string;
  enviadoPor: string | null;
  podeTirar: boolean;
  /** É o contrato de prestação de serviço que o modelo exigiu (MEL-1438). */
  contrato: boolean;
};

/** O que falta e onde anexar, na nova transferência (17/12/2026, MEL-1438). */
export const FALTA_O_CONTRATO =
  "Falta o contrato de prestação de serviço. Anexe no campo “Contrato de prestação de serviço”, no passo “Detalhes do pedido”: sem ele, este modelo não é enviado.";

/** Na transferência aberta, ao tentar tirar o único contrato. */
export const SO_HA_UM_CONTRATO =
  "Este é o contrato de prestação de serviço, e esta transferência não fica sem ele. Anexe o novo em “Documentos”, marque como contrato no “⋯” dele e depois tire este.";

/** Um arquivo dos Arquivos da empresa, escolhido para ir junto. */
export type ArquivoEscolhido = { id: string; nome: string; pasta: string };

/** "Contrato.pdf", "Contrato.pdf e Alvará.pdf", "Contrato.pdf, Alvará.pdf e mais 3". */
export function nomesDosAnexos(nomes: readonly string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? "";
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]}`;
  if (nomes.length === 3) return `${nomes[0]}, ${nomes[1]} e ${nomes[2]}`;
  return `${nomes[0]}, ${nomes[1]} e mais ${nomes.length - 2}`;
}
