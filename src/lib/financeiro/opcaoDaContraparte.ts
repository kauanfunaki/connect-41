import { formatCnpj, formatCpf } from "@/lib/format";

/** A contraparte como os seletores de lançamento a recebem. */
export type ContraparteDaLista = {
  id: string;
  nome: string;
  documento: string | null;
  /** Veio do cadastro do Omie da empresa (tem o código de lá). */
  doOmie?: boolean;
};

/**
 * A contraparte como opção do `EscolhaComBusca` (09/12/2026, BUG-1294): o nome,
 * o CNPJ/CPF com a máscara na linha de baixo (e "Cadastro do Omie" quando veio
 * de lá), e a busca pelos dígitos do documento. Numa empresa lida do Omie a
 * lista tem o cadastro inteiro de lá (milhares): o `<select>` não serve, e a
 * busca é na lista que a tela já tem — nada vai ao Omie a cada tecla.
 */
export function opcaoDaContraparte(c: ContraparteDaLista): { value: string; label: string; descricao?: string; busca?: string } {
  const documento = c.documento ? (c.documento.length === 11 ? formatCpf(c.documento) : formatCnpj(c.documento)) : null;
  const descricao = [documento, c.doOmie ? "Cadastro do Omie" : null].filter(Boolean).join(" · ");
  return { value: c.id, label: c.nome, ...(descricao ? { descricao } : {}), ...(c.documento ? { busca: c.documento } : {}) };
}
