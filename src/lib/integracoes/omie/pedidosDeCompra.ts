// Pedidos de compra do Omie (03/12/2026, FUN-1001).
//
// Os nomes vêm da documentação pública (`produtos/pedidocompra` ›
// PesquisarPedCompra, app.omie.com.br/api/v1/produtos/pedidocompra/, lida em
// 03/12/2026) e ainda não foram vistos numa resposta real — como em
// `pedidos.ts`, a leitura é defensiva: campo que falta não derruba, só deixa o
// pedido de fora.
//
// Só leitura: o Connect não inclui, altera nem encerra pedido no Omie
// (decisão do Kauan, 03/12/2026: o BPO não vira ERP agora).
//
// Só interessa o pedido ainda em aberto. O filtro vai no pedido ao Omie
// (`FILTRO_DOS_PEDIDOS_DE_COMPRA`): pendentes e faturados pelo fornecedor (a
// nota ainda não chegou, e a conta a pagar nasce no recebimento); nada de
// recebido, cancelado ou encerrado. O recebido em parte fica de fora: parte da
// conta a pagar já existe, e somar o pedido inteiro contaria em dobro. A
// documentação não diz o que cada etapa (`cEtapa`) quer dizer, e por isso a
// etapa não decide nada aqui; como reforço, o pedido em que todo item já foi
// recebido (`nQtdeRec` ≥ `nQtde`) sai.
//
// A documentação não traz o total do pedido nem o nome do fornecedor: o total
// é a soma dos itens (`nValTot`, que já inclui desconto, despesa e imposto) —
// sem itens, a das parcelas —, e o nome vem do cadastro de clientes e
// fornecedores, pelo código (`nCodFor`).
//
// Puro.

import { dataDoExtrato } from "./extrato";
import type { ParcelaDoPedido } from "./pedidos";

export type PedidoDeCompraDoOmie = {
  omieOrderId: string;
  number: string;
  stageCode: string;
  supplierCode: string | null;
  /** A previsão de entrega, "AAAA-MM-DD". */
  forecastKey: string | null;
  totalCentavos: number;
  installments: ParcelaDoPedido[];
  aberto: boolean;
};

/**
 * Os filtros do `PesquisarPedCompra`: o que ainda vai sair do caixa. As
 * flags aceitam "T" ou "F" (documentação).
 */
export const FILTRO_DOS_PEDIDOS_DE_COMPRA = {
  lApenasImportadoApi: "F",
  lExibirPedidosPendentes: "T",
  lExibirPedidosFaturados: "T",
  lExibirPedidosFatParciais: "T",
  lExibirPedidosRecebidos: "F",
  lExibirPedidosRecParciais: "F",
  lExibirPedidosCancelados: "F",
  lExibirPedidosEncerrados: "F",
} as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

function centavos(v: unknown): number | null {
  const n = numero(v);
  return n === null ? null : Math.round(n * 100);
}

function inteiro(v: unknown): number | null {
  const n = numero(v);
  return n === null ? null : Math.round(n);
}

/** A página do `PesquisarPedCompra`: os pedidos e quantas páginas há. */
export function lerPaginaDePedidosDeCompra(corpo: unknown): { itens: unknown[]; totalDePaginas: number } {
  const o = obj(corpo);
  const total = Number(o.nTotalPaginas ?? 1);
  return { itens: lista(o.pedidos_pesquisa), totalDePaginas: Number.isFinite(total) && total > 0 ? total : 1 };
}

/**
 * Um item de `pedidos_pesquisa`. As parcelas: as do pedido, pelo valor ou pelo
 * percentual do total; sem parcelas no pedido, uma só, na previsão de entrega.
 */
export function lerPedidoDeCompra(item: unknown): PedidoDeCompraDoOmie | null {
  const p = obj(item);
  const cab = obj(p.cabecalho_consulta);
  const id = texto(cab.nCodPed);
  if (!id) return null;

  const produtos = lista(p.produtos_consulta).map(obj);
  const somaDosItens = produtos.reduce((s, i) => s + (centavos(i.nValTot) ?? 0), 0);
  const recebidoPorInteiro =
    produtos.length > 0 &&
    produtos.every((i) => {
      const pedida = numero(i.nQtde) ?? 0;
      return pedida > 0 && (numero(i.nQtdeRec) ?? 0) >= pedida;
    });

  const linhas = lista(p.parcelas_consulta).map(obj);
  const somaDasParcelas = linhas.reduce((s, l) => s + (centavos(l.nValor) ?? 0), 0);
  const totalCentavos = somaDosItens !== 0 ? somaDosItens : somaDasParcelas;

  const parcelas: ParcelaDoPedido[] = [];
  for (const l of linhas) {
    const pct = numero(l.nPercent);
    const valor = centavos(l.nValor) || (pct !== null ? Math.round((totalCentavos * pct) / 100) : null);
    if (!valor) continue;
    parcelas.push({ vencimento: dataDoExtrato(l.dVencto), dias: inteiro(l.nDias), centavos: valor });
  }
  if (parcelas.length === 0 && totalCentavos !== 0) parcelas.push({ vencimento: null, dias: 0, centavos: totalCentavos });

  const fornecedor = texto(cab.nCodFor);
  return {
    omieOrderId: id.slice(0, 30),
    number: (texto(cab.cNumero) || id).slice(0, 20),
    stageCode: texto(cab.cEtapa).slice(0, 4),
    supplierCode: fornecedor && fornecedor !== "0" ? fornecedor : null,
    forecastKey: dataDoExtrato(cab.dDtPrevisao),
    totalCentavos,
    installments: parcelas,
    aberto: !recebidoPorInteiro,
  };
}
