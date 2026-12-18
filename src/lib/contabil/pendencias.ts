// As pendências do passo 2 com a regra ao lado (18/12/2026, MIG-1085, desenho
// B): andar pela lista sem fechar o painel e tirar da contabilidade com motivo,
// "só este fornecedor" ou "todo o CFOP", como no SPED Generator. Puro.

import type { Pendencia } from "./lancamentos";

export const chaveDaPendencia = (p: Pick<Pendencia, "cnpjFornecedor" | "cfop">) => `${p.cnpjFornecedor}|${p.cfop}`;

/** A pendência depois da atual, na ordem da lista; nenhuma depois da última. */
export function proximaPendencia<T extends Pick<Pendencia, "cnpjFornecedor" | "cfop">>(lista: readonly T[], atual: string): T | null {
  const i = lista.findIndex((p) => chaveDaPendencia(p) === atual);
  if (i < 0) return lista[0] ?? null;
  return lista[i + 1] ?? null;
}

/**
 * Os jeitos de tirar a pendência da contabilidade. "Só este fornecedor" pede
 * CPF/CNPJ (a regra é do fornecedor); "todo o CFOP" pede CFOP (a NFS-e não
 * tem) e vale para qualquer fornecedor daquele CFOP.
 */
export function escoposParaTirar(p: Pick<Pendencia, "cnpjFornecedor" | "cfop">): { fornecedor: boolean; cfop: boolean } {
  return { fornecedor: /^(\d{11}|\d{14})$/.test(p.cnpjFornecedor), cfop: /^\d{4}$/.test(p.cfop) };
}

/** A semelhança da conta sugerida, como a tela mostra: "87%". */
export const percentualDaSemelhanca = (semelhanca: number) => `${Math.round(semelhanca * 100)}%`;

/** O item depois do atual numa lista qualquer, pela chave dele (Pagamentos sem nota, desenho C). */
export function proximoDaLista<T>(lista: readonly T[], atual: string, chaveDe: (item: T) => string): T | null {
  const i = lista.findIndex((x) => chaveDe(x) === atual);
  return i < 0 ? null : lista[i + 1] ?? null;
}

/** O que o painel ao lado deixa resolver numa pendência dos pagamentos sem nota. */
export type ResolucaoDoPagamento = "credito_do_fornecedor" | "credito_pelo_nome" | "debito_da_categoria" | "corrigir_documento";
export function resolucaoDoPagamento(p: { falta: string; temDocumento: boolean }): ResolucaoDoPagamento {
  if (p.falta === "conta_credito") return p.temDocumento ? "credito_do_fornecedor" : "credito_pelo_nome";
  if (p.falta === "codigo_debito") return "debito_da_categoria";
  return "corrigir_documento";
}
