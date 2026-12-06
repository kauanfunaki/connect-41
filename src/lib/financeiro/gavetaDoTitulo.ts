// A gaveta do título em Contas a pagar e a receber (06/12/2026, MEL-1150,
// seção 2, alternativa A do paralelo BPO × Omie): o título abre ao lado da
// lista, com as abas do registro no Omie — Pagamentos (ou Recebimentos),
// Detalhes e Rateio —, para ler sem abrir o diálogo de edição.
//
// Cálculo puro: o servidor (`gavetaDoTituloServidor.ts`) lê o banco, e isto
// monta o que a gaveta mostra.

import type { SituacaoDaConta } from "./contas";

/** De onde veio a baixa — os valores de `FinancePaymentOrigin`. */
export type OrigemDaBaixa = "MANUAL" | "LANCAMENTO" | "CONCILIACAO" | "TRANSFERENCIA" | "OMIE" | "MIGRACAO";

export const ROTULO_DA_ORIGEM_DA_BAIXA: Record<OrigemDaBaixa, string> = {
  MANUAL: "Baixa no Connect",
  LANCAMENTO: "Lançada já paga",
  CONCILIACAO: "Conciliação",
  TRANSFERENCIA: "Transferência",
  OMIE: "Omie",
  MIGRACAO: "Migração",
};

export type PagamentoDaGaveta = {
  id: string;
  /** O dia da baixa em São Paulo, "AAAA-MM-DD". */
  dia: string;
  principalCentavos: number;
  jurosCentavos: number;
  multaCentavos: number;
  descontoCentavos: number;
  /** O que saiu ou entrou no banco. */
  totalCentavos: number;
  conta: string | null;
  origem: OrigemDaBaixa;
  nota: string | null;
};

export type ParteDoRateio = {
  categoria: string | null;
  centro: string | null;
  projeto: string | null;
  valorCentavos: number;
  /** Com uma casa decimal; as partes somam 100. */
  percentual: number;
};

export type TituloDaGaveta = {
  id: string;
  aPagar: boolean;
  contraparte: string;
  documentoDaContraparte: string | null;
  empresa: string;
  valorCentavos: number;
  situacao: SituacaoDaConta;
  /** "AAAA-MM-DD". */
  vencimento: string;
  previsao: string | null;
  emissao: string | null;
  competencia: string;
  numeroDocumento: string | null;
  descricao: string | null;
  categoria: string | null;
  centro: string | null;
  projeto: string | null;
  contaPrevista: string | null;
  /** O código do título no Omie, quando veio de lá. */
  numeroNoOmie: string | null;
  /** Veio do Omie e a empresa ainda é lida de lá: paga-se e altera-se no Omie. */
  presaAoOmie: boolean;
  documentoId: string | null;
  pagamentos: PagamentoDaGaveta[];
  baixadoCentavos: number;
  saldoCentavos: number;
  rateio: ParteDoRateio[];
};

type AlocacaoLida = { categoria: string | null; centro: string | null; projeto: string | null; valorCentavos: number };

/**
 * As partes do rateio com o percentual de cada uma. Sem rateio gravado, o
 * título inteiro é uma parte só, com a categoria, o centro e o projeto dele
 * — como o Omie mostra a aba Rateio de um título de uma categoria.
 *
 * O percentual é arredondado a uma casa, e a diferença do arredondamento vai
 * para a maior parte: a coluna soma 100,0.
 */
export function partesDoRateio(valorCentavos: number, alocacoes: readonly AlocacaoLida[], doTitulo: Omit<AlocacaoLida, "valorCentavos">): ParteDoRateio[] {
  const partes = alocacoes.length > 0 ? alocacoes : [{ ...doTitulo, valorCentavos }];
  const total = partes.reduce((s, p) => s + p.valorCentavos, 0);
  if (total <= 0) return partes.map((p) => ({ ...p, percentual: 0 }));
  const comPercentual = partes.map((p) => ({ ...p, percentual: Math.round((p.valorCentavos / total) * 1000) / 10 }));
  const soma = Math.round(comPercentual.reduce((s, p) => s + p.percentual, 0) * 10) / 10;
  const sobra = Math.round((100 - soma) * 10) / 10;
  if (sobra !== 0) {
    let maior = 0;
    comPercentual.forEach((p, i) => {
      if (p.valorCentavos > comPercentual[maior]!.valorCentavos) maior = i;
    });
    comPercentual[maior]!.percentual = Math.round((comPercentual[maior]!.percentual + sobra) * 10) / 10;
  }
  return comPercentual;
}

/** O endereço da lista com a gaveta deste título aberta (ou fechada, com `null`), sem mexer nos outros filtros. */
export function enderecoComTitulo(base: string, consulta: string, id: string | null): string {
  const q = new URLSearchParams(consulta);
  if (id) q.set("titulo", id);
  else q.delete("titulo");
  const texto = q.toString();
  return texto ? `${base}?${texto}` : base;
}
