// O pedido do vale-transporte do mês, no quadro de Conferir (funcionalidade-753;
// bug-1053, 04/12/2026).
//
// O pedido (o que a empresa compra) usa os mesmos dias úteis do desconto na
// folha (rubrica do papel VALE_TRANSPORTE): os dias úteis do mês proporcionais
// aos dias de salário, então férias, afastamento pelo INSS, suspensão e
// admissão ou saída no mês tiram dias do pedido como tiram do desconto. O VT é
// para o deslocamento casa-trabalho nos dias de trabalho (Lei 7.418/1985,
// art. 1º), e nas férias não há deslocamento.
//
// Antes do cálculo, o quadro mostra o mês cheio. Cálculo anterior a esta
// regra (sem os dias gravados no item) também cai no mês cheio: calcule de novo.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";

export type ItemParaOPedido = { papel: string | null; valor: number; diasUteis?: number };

export type PedidoDoValeTransporte = {
  /** Os dias úteis do pedido: os do desconto na folha, ou o mês cheio antes do cálculo. */
  dias: number;
  /** Custo diário × dias, ou nulo sem o custo no contrato. */
  compra: number | null;
  /** O que a folha descontou, ou nulo antes do cálculo. */
  desconto: number | null;
  /** O que a empresa paga: o pedido menos o desconto, nunca negativo. */
  custoDaEmpresa: number | null;
};

export function pedidoDoValeTransporte(e: { custoDiario: number | null; diasUteisDoMes: number; itens: readonly ItemParaOPedido[] | null }): PedidoDoValeTransporte {
  const doVt = e.itens ? e.itens.filter((i) => i.papel === "VALE_TRANSPORTE") : null;
  const desconto = doVt ? r2(doVt.reduce((s, i) => s + i.valor, 0)) : null;
  // Calculado sem a rubrica do VT: a folha não teve dias de salário (o mês todo
  // de férias ou afastado), então não há o que pedir.
  const dias = doVt === null ? e.diasUteisDoMes : doVt.length === 0 ? 0 : (doVt.find((i) => typeof i.diasUteis === "number")?.diasUteis ?? e.diasUteisDoMes);
  const compra = e.custoDiario !== null ? r2(e.custoDiario * dias) : null;
  const custoDaEmpresa = compra !== null && desconto !== null ? Math.max(0, r2(compra - desconto)) : null;
  return { dias, compra, desconto, custoDaEmpresa };
}
