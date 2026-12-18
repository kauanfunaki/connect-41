// O balancete e o razão da Domínio no Connect (18/12/2026, FUN-1463) — as regras que a tela também
// usa, sem banco e sem leitor de arquivo, para os componentes de cliente importarem daqui.
//
// A Domínio continua o livro oficial. O Contábil exporta de lá o balancete e o razão do mês, importa
// aqui e consulta o saldo e o razão de uma conta sem abrir a Domínio. Dinheiro em centavos inteiros,
// com sinal: positivo é devedor, negativo é credor (a convenção do motor da Revisão do fechamento).


export const MODULO_DO_BALANCETE = "contabil_balancete";
export const CAMINHO_DO_BALANCETE = "/balancete-razao";
export const MB_POR_ARQUIVO = 20;

export const TIPOS_DA_IMPORTACAO = ["balancete", "razao"] as const;
export type TipoDaImportacao = (typeof TIPOS_DA_IMPORTACAO)[number];
export const ROTULO_DO_TIPO: Record<TipoDaImportacao, string> = { balancete: "Balancete", razao: "Razão" };
export const ehTipoDaImportacao = (v: unknown): v is TipoDaImportacao => typeof v === "string" && (TIPOS_DA_IMPORTACAO as readonly string[]).includes(v);

/** Os formatos aceitos por tipo, para o `accept` do campo e para a recusa no servidor. */
export const FORMATOS_ACEITOS: Record<TipoDaImportacao, readonly string[]> = {
  balancete: ["pdf", "xlsx", "xls", "csv", "txt"],
  razao: ["pdf", "xlsx", "xls", "txt"],
};
export const acceptDoTipo = (tipo: TipoDaImportacao) => FORMATOS_ACEITOS[tipo].map((f) => "." + f).join(",");

/** A extensão do arquivo, em minúsculas e sem o ponto ("" sem extensão). */
export function formatoDoArquivo(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i + 1).toLowerCase();
}

/** Uma linha do arquivo que não entrou, com o lugar e o motivo. */
export type Ignorada = { onde: string; motivo: string };

/** Quantas linhas ignoradas a importação guarda (o resto entra como contagem). */
export const MAX_IGNORADAS_GUARDADAS = 200;

/** "AAAA-MM" válido. */
export const ehCompetencia = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** "2026-03" → "03/2026". */
export const competenciaBR = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1.234,56" de centavos, sem sinal. */
export function valorBR(centavos: number): string {
  return DUAS_CASAS.format(Math.abs(centavos) / 100);
}

/** O saldo como a Domínio escreve: "1.234,56 D", "1.234,56 C" ou "0,00". */
export function saldoComLado(centavos: number): string {
  if (centavos === 0) return "0,00";
  return `${valorBR(centavos)} ${centavos > 0 ? "D" : "C"}`;
}

/** Sem acento e em minúsculas, para a busca. */
export function semAcento(t: string): string {
  return t.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
}

export type ContaDoBalancete = {
  codigo: string | null;
  classificacao: string;
  descricao: string;
  saldoAnterior: number;
  debito: number;
  credito: number;
  saldoAtual: number;
};

/** As contas cuja classificação, código reduzido ou descrição contém o que foi digitado. */
export function filtrarContas<T extends Pick<ContaDoBalancete, "codigo" | "classificacao" | "descricao">>(contas: readonly T[], busca: string | null | undefined): T[] {
  const alvo = semAcento((busca ?? "").trim());
  if (!alvo) return [...contas];
  return contas.filter((c) => [c.classificacao, c.codigo ?? "", semAcento(c.descricao)].some((v) => v.toLowerCase().includes(alvo)));
}

/** O nível da conta pela classificação ("1.1.1.01" → 4): a tela recua as analíticas. */
export const nivelDaClassificacao = (c: string) => (c ? c.split(".").filter(Boolean).length : 1);

/**
 * A chave da conta na tela e no endereço: o código reduzido, que é o que o razão usa; sem ele (o
 * balancete sem a coluna), a classificação.
 */
export const chaveDaConta = (c: Pick<ContaDoBalancete, "codigo" | "classificacao">) => c.codigo || c.classificacao;
