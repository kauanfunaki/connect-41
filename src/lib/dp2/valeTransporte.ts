// Os dias do vale-transporte e o pedido do mês (funcionalidade-753; bug-1053 e
// MEL-1106, 04/12/2026).
//
// Os dias (MEL-1106, decisão do Kauan): os dias úteis do mês contados no
// calendário — os do contrato (da admissão ao desligamento), fora dos dias de
// férias, de afastamento (qualquer motivo, inclusive os 15 dias pagos pela
// empresa) e de suspensão. O calendário é o mesmo do motor: feriados nacionais
// e os da empresa, o sábado como descanso pela configuração e os dias de
// descanso da jornada. O VT cobre o deslocamento residência-trabalho nos dias
// de trabalho (Lei 7.418/1985, art. 1º); sem trabalho no dia, não há
// deslocamento a custear. Até aqui os dias eram os úteis do mês na proporção
// dos dias de salário, que podia diferir do calendário em um dia ou mais.
//
// O pedido (o que a empresa compra) usa os mesmos dias do desconto na folha
// (rubrica do papel VALE_TRANSPORTE). Antes do cálculo, o quadro mostra o mês
// cheio. Cálculo anterior ao bug-1053 (sem os dias gravados no item) também cai
// no mês cheio: calcule de novo.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { listaDeDiasUteis, type OpcoesDoCalendario } from "./calendario";

/** Um período sem deslocamento ("AAAA-MM-DD"; sem fim = até o fim do mês). */
export type PeriodoSemTrabalho = { de: string; ate: string | null };

/** Os dias úteis do VT no mês: os do calendário dentro do contrato, fora dos períodos sem trabalho. */
export function diasUteisDoValeTransporte(e: {
  ano: number;
  mes: number;
  feriadosLocais?: readonly string[];
  calendario?: OpcoesDoCalendario;
  admissao: string | null;
  desligamento: string | null;
  semTrabalho: readonly PeriodoSemTrabalho[];
}): number {
  const dentro = (dia: string, p: PeriodoSemTrabalho) => dia >= p.de && (p.ate === null || dia <= p.ate);
  return listaDeDiasUteis(e.ano, e.mes, e.feriadosLocais ?? [], e.calendario ?? {}).filter(
    (dia) => (!e.admissao || dia >= e.admissao) && (!e.desligamento || dia <= e.desligamento) && !e.semTrabalho.some((p) => dentro(dia, p))
  ).length;
}

/** O período da suspensão: da data, por tantos dias corridos. */
export function periodoDaSuspensao(data: string, dias: number): PeriodoSemTrabalho {
  const fim = new Date(Date.UTC(Number(data.slice(0, 4)), Number(data.slice(5, 7)) - 1, Number(data.slice(8, 10)) + Math.max(1, dias) - 1));
  return { de: data, ate: fim.toISOString().slice(0, 10) };
}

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
