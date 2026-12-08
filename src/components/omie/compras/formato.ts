// Os endereços da tela Notas a receber (08/12/2026, módulo 5 do plano do BPO).
// O formato dos números e das datas é o do Estoque do cliente. Puro.

import { moeda } from "@/lib/financeiro/formato";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import type { SituacaoDaLeituraDasNotas } from "@/lib/integracoes/omie/recebimentosServidor";

export { qtd, dataBr, hora } from "../estoque/formato";

/** A leitura como o "Atualizado há X" recebe: instantes em milissegundos, que passam ao cliente. */
export function leituraDasNotasNaTela(l: SituacaoDaLeituraDasNotas): LeituraNaTela {
  const ms = (d: Date | null) => (d ? d.getTime() : null);
  return { lendo: l.lendo, comecouEm: ms(l.comecouEm), lidaEm: ms(l.lidaEm), terminouEm: ms(l.terminouEm), falhou: !l.lendo && l.erro !== null, gatilho: l.gatilho };
}

export const ENDERECO_DAS_NOTAS = "/notas-a-receber";

/** Reais (número do Omie, com centavos) como a tela escreve; nulo é "—". */
export const reaisDoOmie = (n: number | null) => (n === null ? "—" : moeda(Math.round(n * 100)));

/** O preço unitário com até 6 casas, como o Omie guarda. */
export const unitario = (n: number | null) =>
  n === null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(n);

/** "5101" → "5.101", como o Omie escreve. */
export const cfopBr = (c: string | null) => (!c ? "—" : /^\d{4}$/.test(c) ? `${c[0]}.${c.slice(1)}` : c);

/** O que a URL da tela guarda. A situação padrão (A conferir) não vai na URL. */
export type ParametrosDasNotas = {
  empresa?: string;
  situacao?: string;
  etapa?: string;
  alerta?: string;
  q?: string;
  pagina?: string;
  /** O `nIdReceb` da nota aberta na gaveta. */
  nota?: string;
};

const ORDEM: (keyof ParametrosDasNotas)[] = ["empresa", "situacao", "etapa", "alerta", "q", "pagina", "nota"];

/** O endereço da tela com os parâmetros de agora, trocando os de `mudar` (`null` tira). */
export function hrefDasNotas(atual: ParametrosDasNotas, mudar: Partial<Record<keyof ParametrosDasNotas, string | null>> = {}): string {
  const q = new URLSearchParams();
  for (const chave of ORDEM) {
    const valor = chave in mudar ? mudar[chave] : atual[chave];
    if (!valor) continue;
    if (chave === "situacao" && valor === "a-conferir") continue;
    if (chave === "pagina" && valor === "1") continue;
    q.set(chave, valor);
  }
  const t = q.toString();
  return t ? `${ENDERECO_DAS_NOTAS}?${t}` : ENDERECO_DAS_NOTAS;
}
