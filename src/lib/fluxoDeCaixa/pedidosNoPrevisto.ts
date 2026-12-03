// As parcelas de um pedido do Omie como títulos do previsto: os de venda
// (fase 2, 26/11/2026) como recebimento e os de compra (03/12/2026, FUN-1001)
// como pagamento, com o mesmo tratamento.
//
// O vencimento é o da parcela, ou a previsão (de faturamento na venda, de
// entrega na compra) mais os dias dela. Parcela sem data, sem valor ou com a
// data no passado fica de fora: pedido não é título, e a data vencida não é
// atraso (como na planilha do cliente).
//
// Puro.

import { vencimentoDaParcela, type ParcelaDoPedido } from "@/lib/integracoes/omie/pedidos";
import type { TituloDoPrevisto } from "./projecao";

export type PedidoNoPrevisto = {
  id: string;
  number: string;
  contraparte: string;
  /** A previsão do pedido, "AAAA-MM-DD". */
  previsaoKey: string | null;
  /** O JSON gravado (`installments`). */
  parcelas: unknown;
  /** O nome do item dentro da linha: a etapa (venda) ou "Pedidos de compra". */
  item: string;
};

/** O prefixo do id do título e o rótulo da descrição, por lado. */
const DO_LADO = {
  RECEBER: { prefixo: "pedido", rotulo: "Pedido" },
  PAGAR: { prefixo: "compra", rotulo: "Pedido de compra" },
} as const;

export function titulosDoPedido(p: PedidoNoPrevisto, kind: "RECEBER" | "PAGAR", hojeKey: string): TituloDoPrevisto[] {
  const parcelas = (Array.isArray(p.parcelas) ? p.parcelas : []) as ParcelaDoPedido[];
  const lado = DO_LADO[kind];
  const saida: TituloDoPrevisto[] = [];
  parcelas.forEach((parcela, i) => {
    const vencimento = vencimentoDaParcela(p.previsaoKey, parcela);
    if (!vencimento || vencimento < hojeKey || !parcela.centavos) return;
    saida.push({
      id: `${lado.prefixo}:${p.id}:${i + 1}`,
      kind,
      centavos: parcela.centavos,
      vencimentoKey: vencimento,
      previsaoKey: null,
      categoryId: null,
      contraparte: p.contraparte,
      descricao: `${lado.rotulo} ${p.number}${parcelas.length > 1 ? ` · parcela ${i + 1}/${parcelas.length}` : ""}`,
      pedido: { etapa: p.item },
    });
  });
  return saida;
}
