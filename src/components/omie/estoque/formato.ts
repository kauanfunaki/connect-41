// O formato dos números e os endereços da tela Estoque do cliente (06/12/2026,
// MEL-1145). Puro: serve às abas, à gaveta e à página.

import { moeda } from "@/lib/financeiro/formato";
import { formatInstantTime } from "@/lib/format";

const QUANTIDADE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const qtd = (n: number | null) => (n === null ? "—" : QUANTIDADE.format(n));
/** Quantidade com sinal, para o extrato: "+100", "−20". */
export const qtdComSinal = (n: number | null) => (n === null ? "—" : n > 0 ? `+${QUANTIDADE.format(n)}` : n < 0 ? `−${QUANTIDADE.format(-n)}` : "0");
export const reais = (n: number | null) => (n === null ? "—" : moeda(Math.round(n * 100)));
export const dataBr = (key: string | null) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : "—");
export const hora = (d: Date | null) => (d ? formatInstantTime(d, { hour: "2-digit", minute: "2-digit" }) : "—");

export const ENDERECO_DO_ESTOQUE = "/estoque-do-omie";

export type AbaDoEstoque = "posicao" | "movimentos" | "locais";

/** O que a URL da tela guarda. A aba padrão (Posição) não vai na URL. */
export type ParametrosDoEstoque = {
  empresa?: string;
  aba?: string;
  q?: string;
  pagina?: string;
  local?: string;
  /** O `?recorte=` de antes de 08/12/2026, lido como situação ou saldo (`lerRecorte`). */
  recorte?: string;
  /** Os campos do painel de Filtros da Posição (08/12/2026, BUG-1200). */
  situacao?: string;
  saldo?: string;
  produto?: string;
  periodo?: string;
};

const ORDEM: (keyof ParametrosDoEstoque)[] = ["empresa", "aba", "local", "situacao", "saldo", "recorte", "periodo", "q", "pagina", "produto"];

/** O endereço da tela com os parâmetros de agora, trocando os de `mudar` (`null` tira). */
export function hrefDoEstoque(atual: ParametrosDoEstoque, mudar: Partial<Record<keyof ParametrosDoEstoque, string | null>> = {}): string {
  const q = new URLSearchParams();
  for (const chave of ORDEM) {
    const valor = chave in mudar ? mudar[chave] : atual[chave];
    if (!valor) continue;
    if (chave === "aba" && valor === "posicao") continue;
    if (chave === "pagina" && valor === "1") continue;
    q.set(chave, valor);
  }
  const t = q.toString();
  return t ? `${ENDERECO_DO_ESTOQUE}?${t}` : ENDERECO_DO_ESTOQUE;
}
