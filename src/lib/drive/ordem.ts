// A ordem das listas dos Arquivos pela coluna clicada, como no Explorador do
// Windows (17/12/2026, MEL-1418). Fica na URL: `?ordem=data&sentido=desc`.
//
// Desde 18/12/2026 (MEL-1476, decisão C1) a ordem é lembrada por pessoa: a
// URL sem `ordem` usa a última que a pessoa escolheu (uma para a lista de
// empresas, outra para dentro das pastas), guardada em `UsuarioPreferencia`.
// `?ordem=padrao` volta à ordem de sempre e esquece a guardada.

export type Sentido = "asc" | "desc";
export type Ordem<C extends string = string> = { por: C; sentido: Sentido };

/** As colunas da lista de uma pasta. */
export const COLUNAS_DA_PASTA = ["nome", "data", "tipo", "tamanho", "enviadoPor"] as const;
export type ColunaDaPasta = (typeof COLUNAS_DA_PASTA)[number];

/** O valor de `?ordem=` que volta à ordem de sempre. */
export const ORDEM_DE_SEMPRE = "padrao";

/** O primeiro clique: texto de A a Z; data e quantidade, do maior para o menor. */
const primeiroSentido = (coluna: string): Sentido => (coluna === "data" || coluna === "tamanho" || coluna === "arquivos" ? "desc" : "asc");

/** A ordem da URL, ou `null` (a de sempre) para o que não é coluna desta lista. */
export function lerOrdem<C extends string>(colunas: readonly C[], params: { ordem?: string | string[]; sentido?: string | string[] }): Ordem<C> | null {
  const por = colunas.find((c) => c === params.ordem);
  if (!por) return null;
  return { por, sentido: params.sentido === "asc" || params.sentido === "desc" ? params.sentido : primeiroSentido(por) };
}

/** A ordem guardada (JSON do banco), conferida contra as colunas de hoje. */
export function ordemDoValor<C extends string>(colunas: readonly C[], valor: unknown): Ordem<C> | null {
  if (!valor || typeof valor !== "object") return null;
  const v = valor as { por?: unknown; sentido?: unknown };
  const por = colunas.find((c) => c === v.por);
  if (!por || (v.sentido !== "asc" && v.sentido !== "desc")) return null;
  return { por, sentido: v.sentido };
}

/**
 * A ordem que vale na tela e o que gravar (C1): a da URL ganha e passa a ser a
 * guardada; `?ordem=padrao` volta à de sempre e apaga a guardada; sem nada na
 * URL, vale a guardada. `gravar` só vem quando a guardada muda.
 */
export function resolverOrdem<C extends string>(
  colunas: readonly C[],
  params: { ordem?: string | string[]; sentido?: string | string[] },
  guardada: unknown
): { ordem: Ordem<C> | null; gravar?: { valor: Ordem<C> | null } } {
  const salva = ordemDoValor(colunas, guardada);
  if (params.ordem === ORDEM_DE_SEMPRE) return salva ? { ordem: null, gravar: { valor: null } } : { ordem: null };
  const daUrl = lerOrdem(colunas, params);
  if (!daUrl) return { ordem: salva };
  const igual = salva?.por === daUrl.por && salva.sentido === daUrl.sentido;
  return igual ? { ordem: daUrl } : { ordem: daUrl, gravar: { valor: daUrl } };
}

/** O que o clique no cabeçalho pede: outra coluna começa no sentido dela; a mesma inverte. */
export function proximaOrdem(atual: Ordem | null, coluna: string): Ordem {
  if (atual?.por !== coluna) return { por: coluna, sentido: primeiroSentido(coluna) };
  return { por: coluna, sentido: atual.sentido === "asc" ? "desc" : "asc" };
}

/** A ordem como parâmetros da URL; a de sempre não escreve nada. */
export const parametrosDaOrdem = (ordem: Ordem | null): Record<string, string> => (ordem ? { ordem: ordem.por, sentido: ordem.sentido } : {});

/**
 * Ordena em memória por uma coluna, com o desempate pelo nome: para as listas
 * curtas que já chegaram inteiras (o resultado de uma busca). O vazio (`null`)
 * fica sempre no fim, nos dois sentidos.
 */
export function ordenarEmMemoria<T>(itens: readonly T[], ordem: Ordem | null, valor: (item: T, coluna: string) => string | number | null, nome: (item: T) => string): T[] {
  if (!ordem) return [...itens];
  const sinal = ordem.sentido === "asc" ? 1 : -1;
  const pelo = (a: T, b: T) => nome(a).localeCompare(nome(b), "pt-BR", { sensitivity: "base", numeric: true });
  return [...itens].sort((a, b) => {
    const va = valor(a, ordem.por);
    const vb = valor(b, ordem.por);
    if (va === null || vb === null) return va === vb ? pelo(a, b) : va === null ? 1 : -1;
    const dif = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR", { sensitivity: "base", numeric: true });
    return sinal * dif || pelo(a, b);
  });
}
