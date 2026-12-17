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
};

/** Um arquivo dos Arquivos da empresa, escolhido para ir junto. */
export type ArquivoEscolhido = { id: string; nome: string; pasta: string };

/** "Contrato.pdf", "Contrato.pdf e Alvará.pdf", "Contrato.pdf, Alvará.pdf e mais 3". */
export function nomesDosAnexos(nomes: readonly string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? "";
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]}`;
  if (nomes.length === 3) return `${nomes[0]}, ${nomes[1]} e ${nomes[2]}`;
  return `${nomes[0]}, ${nomes[1]} e mais ${nomes.length - 2}`;
}
