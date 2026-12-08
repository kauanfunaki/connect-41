// Os endereços da tela Produção (08/12/2026, FUN-1227). O formato dos
// números e das datas é o do Estoque do cliente. Puro.

export { qtd, dataBr, hora } from "../estoque/formato";

export const ENDERECO_DA_PRODUCAO = "/producao";

export type AbaDaProducao = "ordens" | "estruturas" | "falta";

export const ABAS_DA_PRODUCAO: readonly AbaDaProducao[] = ["ordens", "estruturas", "falta"];

/** O que a URL da tela guarda. A aba padrão (Ordens) não vai na URL. */
export type ParametrosDaProducao = {
  empresa?: string;
  aba?: string;
  /** Aba Ordens: o painel de Filtros. */
  etapa?: string;
  prazo?: string;
  /** Aba Falta comprar: o painel de Filtros. */
  situacao?: string;
  q?: string;
  pagina?: string;
  /** Aba Estruturas: o produto da gaveta. */
  produto?: string;
};

const ORDEM: (keyof ParametrosDaProducao)[] = ["empresa", "aba", "etapa", "prazo", "situacao", "q", "pagina", "produto"];

/** O endereço da tela com os parâmetros de agora, trocando os de `mudar` (`null` tira). */
export function hrefDaProducao(atual: ParametrosDaProducao, mudar: Partial<Record<keyof ParametrosDaProducao, string | null>> = {}): string {
  const q = new URLSearchParams();
  for (const chave of ORDEM) {
    const valor = chave in mudar ? mudar[chave] : atual[chave];
    if (!valor) continue;
    if (chave === "aba" && valor === "ordens") continue;
    if (chave === "pagina" && valor === "1") continue;
    q.set(chave, valor);
  }
  const t = q.toString();
  return t ? `${ENDERECO_DA_PRODUCAO}?${t}` : ENDERECO_DA_PRODUCAO;
}

export function lerAba(v: string | undefined): AbaDaProducao {
  return ABAS_DA_PRODUCAO.find((a) => a === v) ?? "ordens";
}

/** "12,5 %" — a perda da estrutura. */
export const porCento = (n: number | null) => (n === null || n === 0 ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n)} %`);
