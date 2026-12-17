// A ordem das listas dos Arquivos pela coluna clicada, como no Explorador do
// Windows (17/12/2026, MEL-1418). Fica na URL: `?ordem=data&sentido=desc`.

export type Sentido = "asc" | "desc";
export type Ordem<C extends string = string> = { por: C; sentido: Sentido };

/** As colunas da lista de uma pasta. */
export const COLUNAS_DA_PASTA = ["nome", "data", "tipo", "tamanho"] as const;
export type ColunaDaPasta = (typeof COLUNAS_DA_PASTA)[number];

/** O primeiro clique: nome e tipo de A a Z; data e tamanho, do maior para o menor. */
const primeiroSentido = (coluna: string): Sentido => (coluna === "nome" || coluna === "tipo" ? "asc" : "desc");

/** A ordem da URL, ou `null` (a de sempre) para o que não é coluna desta lista. */
export function lerOrdem<C extends string>(colunas: readonly C[], params: { ordem?: string | string[]; sentido?: string | string[] }): Ordem<C> | null {
  const por = colunas.find((c) => c === params.ordem);
  if (!por) return null;
  return { por, sentido: params.sentido === "asc" || params.sentido === "desc" ? params.sentido : primeiroSentido(por) };
}

/** O que o clique no cabeçalho pede: outra coluna começa no sentido dela; a mesma inverte. */
export function proximaOrdem(atual: Ordem | null, coluna: string): Ordem {
  if (atual?.por !== coluna) return { por: coluna, sentido: primeiroSentido(coluna) };
  return { por: coluna, sentido: atual.sentido === "asc" ? "desc" : "asc" };
}

/** A ordem como parâmetros da URL; a de sempre não escreve nada. */
export const parametrosDaOrdem = (ordem: Ordem | null): Record<string, string> => (ordem ? { ordem: ordem.por, sentido: ordem.sentido } : {});
