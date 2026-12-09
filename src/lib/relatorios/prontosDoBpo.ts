// Os relatórios prontos dos modelos do BPO (08/12/2026, MEL-1150, ponto 2,
// FUN-1230): o
// que o BPO abre toda semana no Omie, como cartões da aba Prontos dos
// Relatórios. Dois chegaram com o Connect já lendo o dado:
//
// - **Pedidos a faturar** — os modelos "pedidos efetivados × em produção" e
//   "vendas efetivadas × orçamentos": os pedidos de venda em aberto, parcela a
//   parcela, por situação, etapa e cliente, com o resumo do que falta faturar
//   por etapa e por mês da previsão (a aba de observações dos dois modelos).
// - **Faturamento do mês** — o modelo de fechamento do faturamento: as notas que
//   a empresa emitiu no período, com o CFOP e o total; a nota de entrada que a
//   própria empresa emite (a devolução) entra subtraindo, como no modelo.
//
// O quarto modelo (compras por categoria, item a item da nota de entrada)
// chegou depois, com a leitura dos recebimentos de NF-e do Omie: o cálculo
// dele está em `comprasPorCategoria.ts` (08/12/2026, módulo 5 do plano).
//
// Cálculo puro: os filtros do endereço, as linhas, os totais e o que vai para o
// Excel e o PDF. A leitura do banco é de `prontosDoBpoServidor.ts`.

import { vencimentoDaParcela, type ParcelaDoPedido } from "@/lib/integracoes/omie/pedidos";
import { formatarCompetencia, formatarReaisDeCentavos } from "@/lib/format";
import type { AbaDaTabela, ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { BlocoDoPdf } from "@/lib/dp2/tabelaPdf";
import { lerPeriodoEmDias, lerPeriodoOpcional, periodoDoAtalho } from "./periodoDosProntos";

// ─── O catálogo ──────────────────────────────────────────────────────────────

export type RelatorioDoBpo = "pedidos-a-faturar" | "faturamento-do-mes" | "faturamento-das-notas" | "compras-por-categoria" | "notas-de-compra" | "produtos-e-estoque";

/**
 * A seção da aba Prontos em que o cartão aparece (08/12/2026: "Compras" chegou
 * com as notas de entrada; 09/12/2026, MEL-1291: "Estoque", com a posição do
 * Estoque do cliente).
 */
export type SecaoDoBpo = "vendas" | "compras" | "estoque";

export const ROTULO_DA_SECAO: Record<SecaoDoBpo, string> = { vendas: "Vendas e faturamento", compras: "Compras", estoque: "Estoque" };

export type CartaoDoBpo = { id: RelatorioDoBpo; rotulo: string; descricao: string; caminho: string; secao: SecaoDoBpo };

/** Os cartões da aba Prontos que vêm dos modelos do BPO, na ordem da semana dele. */
export const RELATORIOS_DO_BPO: readonly CartaoDoBpo[] = [
  {
    id: "pedidos-a-faturar",
    rotulo: "Pedidos a faturar",
    descricao: "Os pedidos de venda em aberto no Omie, parcela a parcela, com o total por etapa e por mês da previsão.",
    caminho: "/tabela-dinamica/pedidos-a-faturar",
    secao: "vendas",
  },
  {
    id: "faturamento-do-mes",
    rotulo: "Faturamento do mês",
    descricao: "As notas que a empresa emitiu no período, com o CFOP e o total do fechamento.",
    caminho: "/tabela-dinamica/faturamento-do-mes",
    secao: "vendas",
  },
  {
    // 09/12/2026, MEL-1291 (retorno do BPO no CHA-21): as NF-e e NFS-e
    // emitidas, autorizadas e canceladas, por cliente e mês (`notasEmitidas.ts`).
    id: "faturamento-das-notas",
    rotulo: "Faturamento das notas emitidas",
    descricao: "As NF-e e NFS-e emitidas no período, autorizadas e canceladas, com o total por cliente e por mês.",
    caminho: "/tabela-dinamica/faturamento-das-notas",
    secao: "vendas",
  },
  {
    // O quarto modelo (08/12/2026, módulo 5 do plano do BPO): chegou com a
    // leitura dos recebimentos de NF-e (`comprasPorCategoria.ts`).
    id: "compras-por-categoria",
    rotulo: "Compras por categoria",
    descricao: "Os itens das notas de entrada recebidas no Omie, com o total por categoria e por mês.",
    caminho: "/tabela-dinamica/compras-por-categoria",
    secao: "compras",
  },
  {
    // 09/12/2026, MEL-1291: as notas de entrada, uma por linha, por
    // fornecedor e data — o mesmo espelho das Compras por categoria (`notasDeCompra.ts`).
    id: "notas-de-compra",
    rotulo: "Notas de compra",
    descricao: "As notas de entrada recebidas no Omie, uma por linha, com o total por fornecedor.",
    caminho: "/tabela-dinamica/notas-de-compra",
    secao: "compras",
  },
  {
    // 09/12/2026, MEL-1291: a posição do Estoque do cliente por produto (`produtosEEstoque.ts`).
    id: "produtos-e-estoque",
    rotulo: "Produtos e estoque",
    descricao: "A posição de estoque por produto, com o saldo, o custo médio, o valor e o que está abaixo do mínimo.",
    caminho: "/tabela-dinamica/produtos-e-estoque",
    secao: "estoque",
  },
];

/** "AAAA-MM-DD" → "dd/mm/aaaa"; o resto como veio. */
export function diaPorExtenso(chave: string | null): string {
  return chave && /^\d{4}-\d{2}-\d{2}$/.test(chave) ? `${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}` : "";
}

/** "AAAA-MM" de `de` a `ate`, com as pontas abertas quando faltam. */
export function periodoPorExtenso(de: string | null, ate: string | null, vazio: string): string {
  if (!de && !ate) return vazio;
  if (!ate) return `${formatarCompetencia(de!)} em diante`;
  if (!de) return `até ${formatarCompetencia(ate)}`;
  return de === ate ? formatarCompetencia(de) : `${formatarCompetencia(de)} a ${formatarCompetencia(ate)}`;
}

// ─── Pedidos a faturar ───────────────────────────────────────────────────────

/** A situação do pedido no Omie, pela previsão de faturamento e o dia de hoje. */
export type SituacaoDoPedido = "atrasado" | "hoje" | "aguardando";

export const ORDEM_DAS_SITUACOES: readonly SituacaoDoPedido[] = ["atrasado", "hoje", "aguardando"];

export const ROTULO_DA_SITUACAO: Record<SituacaoDoPedido, string> = {
  atrasado: "Faturamento atrasado",
  hoje: "Previsto para hoje",
  aguardando: "Aguardando faturamento",
};

/**
 * Como o Omie chama o pedido que ainda não foi faturado: previsão antes de hoje
 * é "Faturamento atrasado", hoje é "Previsto para hoje", depois (ou sem
 * previsão) é "Aguardando faturamento".
 */
export function situacaoDoPedido(previsao: string | null, hojeKey: string): SituacaoDoPedido {
  if (!previsao) return "aguardando";
  return previsao < hojeKey ? "atrasado" : previsao === hojeKey ? "hoje" : "aguardando";
}

/** Um pedido como o espelho do Connect guarda (`salesOrder`), já com os dias em "AAAA-MM-DD". */
export type PedidoAFaturar = {
  id: string;
  numero: string;
  cliente: string;
  etapaCodigo: string;
  inclusao: string | null;
  previsao: string | null;
  totalCentavos: number;
  /** O JSON `installments`, como está no banco. */
  parcelas: unknown;
};

export type ParcelaAFaturar = {
  chave: string;
  pedidoId: string;
  numero: string;
  cliente: string;
  etapaCodigo: string;
  etapa: string;
  situacao: SituacaoDoPedido;
  inclusao: string | null;
  previsao: string | null;
  vencimento: string | null;
  /** "1/3": a parcela e quantas o pedido tem. */
  parcela: string;
  centavos: number;
};

/** As parcelas gravadas no JSON, lidas sem confiar no formato. */
export function lerParcelasGravadas(json: unknown): ParcelaDoPedido[] {
  if (!Array.isArray(json)) return [];
  const saida: ParcelaDoPedido[] = [];
  for (const p of json) {
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    const centavos = typeof o.centavos === "number" && Number.isFinite(o.centavos) ? Math.round(o.centavos) : null;
    if (centavos === null || centavos === 0) continue;
    saida.push({
      vencimento: typeof o.vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.vencimento) ? o.vencimento : null,
      dias: typeof o.dias === "number" && Number.isFinite(o.dias) ? Math.round(o.dias) : null,
      centavos,
    });
  }
  return saida;
}

/** O nome da etapa: o da empresa no Omie, ou o código. */
export const nomeDaEtapaDoPedido = (codigo: string, nomes: ReadonlyMap<string, string>) => nomes.get(codigo) ?? `Etapa ${codigo}`;

/**
 * Uma linha por parcela, como o relatório do Omie ("Valor da Parcela"). O
 * pedido sem parcela gravada entra com uma só, do total, na previsão — o mesmo
 * que a leitura faz.
 */
export function parcelasAFaturar(pedidos: readonly PedidoAFaturar[], nomes: ReadonlyMap<string, string>, hojeKey: string): ParcelaAFaturar[] {
  return pedidos.flatMap((p) => {
    const lidas = lerParcelasGravadas(p.parcelas);
    const parcelas = lidas.length > 0 ? lidas : p.totalCentavos !== 0 ? [{ vencimento: null, dias: 0, centavos: p.totalCentavos }] : [];
    const base = {
      pedidoId: p.id,
      numero: p.numero,
      cliente: p.cliente,
      etapaCodigo: p.etapaCodigo,
      etapa: nomeDaEtapaDoPedido(p.etapaCodigo, nomes),
      situacao: situacaoDoPedido(p.previsao, hojeKey),
      inclusao: p.inclusao,
      previsao: p.previsao,
    };
    return parcelas.map((parcela, i) => ({
      ...base,
      chave: `${p.id}:${i}`,
      vencimento: vencimentoDaParcela(p.previsao, parcela),
      parcela: `${i + 1}/${parcelas.length}`,
      centavos: parcela.centavos,
    }));
  });
}

export type FiltrosDosPedidos = {
  /** O código da etapa, ou `null` (todas). */
  etapa: string | null;
  situacao: SituacaoDoPedido | null;
  /**
   * A previsão de faturamento, em dias "AAAA-MM-DD" (desde 09/12/2026,
   * MEL-1291; era o mês); sem os dois, todas as datas.
   */
  de: string | null;
  ate: string | null;
};

/**
 * Os filtros do endereço. Sem nada, todos os pedidos em aberto, como o modelo.
 * O endereço antigo, por mês (`de=2026-11`), abre o mês inteiro.
 */
export function lerFiltrosDosPedidos(p: Record<string, string | undefined>): FiltrosDosPedidos {
  const periodo = lerPeriodoOpcional(p);
  return {
    etapa: p.etapa && /^[\w-]{1,4}$/.test(p.etapa) ? p.etapa : null,
    situacao: (ORDEM_DAS_SITUACOES as readonly string[]).includes(p.situacao ?? "") ? (p.situacao as SituacaoDoPedido) : null,
    de: periodo?.de ?? null,
    ate: periodo?.ate ?? null,
  };
}

/** Os filtros de volta ao endereço (a exportação leva os mesmos). */
export function paramsDosPedidos(f: FiltrosDosPedidos, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.etapa) q.set("etapa", f.etapa);
  if (f.situacao) q.set("situacao", f.situacao);
  if (f.de) q.set("de", f.de);
  if (f.ate) q.set("ate", f.ate);
  return q;
}

/**
 * O recorte: etapa, situação e o dia da previsão. Com período, o pedido sem
 * previsão fica de fora (não tem dia para cair).
 */
export function filtrarParcelas(parcelas: readonly ParcelaAFaturar[], f: FiltrosDosPedidos): ParcelaAFaturar[] {
  return parcelas.filter((p) => {
    if (f.etapa && p.etapaCodigo !== f.etapa) return false;
    if (f.situacao && p.situacao !== f.situacao) return false;
    if (f.de || f.ate) {
      const dia = p.previsao;
      if (!dia) return false;
      if (f.de && dia < f.de) return false;
      if (f.ate && dia > f.ate) return false;
    }
    return true;
  });
}

/** A ordem do relatório do Omie: situação, etapa (pelo código), cliente, previsão, pedido. */
export function ordenarParcelas(parcelas: readonly ParcelaAFaturar[]): ParcelaAFaturar[] {
  const sit = (s: SituacaoDoPedido) => ORDEM_DAS_SITUACOES.indexOf(s);
  return [...parcelas].sort(
    (a, b) =>
      sit(a.situacao) - sit(b.situacao) ||
      a.etapaCodigo.localeCompare(b.etapaCodigo, "pt-BR", { numeric: true }) ||
      a.cliente.localeCompare(b.cliente, "pt-BR") ||
      (a.previsao ?? "9999").localeCompare(b.previsao ?? "9999") ||
      a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }) ||
      a.chave.localeCompare(b.chave)
  );
}

export type TotalDoGrupo = { pedidos: number; centavos: number };

export type ResumoDosPedidos = {
  total: TotalDoGrupo & { parcelas: number };
  porSituacao: Record<SituacaoDoPedido, TotalDoGrupo>;
  /** Os meses da previsão que têm pedido, em ordem; `null` é "sem previsão", por último. */
  meses: (string | null)[];
  /** Uma linha por etapa (na ordem do código), com o valor de cada mês da previsão. */
  porEtapa: { codigo: string; etapa: string; pedidos: number; valores: number[]; centavos: number }[];
  totalPorMes: number[];
};

/**
 * O resumo do que falta faturar: o total, por situação e o quadro etapa × mês
 * da previsão — a aba de observações dos modelos ("Pedidos efetivados",
 * "Pedidos em produção", "Total a faturar" e o mês a mês da previsão). Os
 * pedidos contam uma vez, mesmo com várias parcelas.
 */
export function resumirPedidos(parcelas: readonly ParcelaAFaturar[]): ResumoDosPedidos {
  const pedidos = new Set<string>();
  const porSituacao = Object.fromEntries(ORDEM_DAS_SITUACOES.map((s) => [s, { pedidos: 0, centavos: 0 }])) as Record<SituacaoDoPedido, TotalDoGrupo>;
  const pedidosDaSituacao = new Map<SituacaoDoPedido, Set<string>>(ORDEM_DAS_SITUACOES.map((s) => [s, new Set()]));
  const mesesVistos = new Set<string | null>();
  for (const p of parcelas) mesesVistos.add(p.previsao ? p.previsao.slice(0, 7) : null);
  const meses = [...mesesVistos].sort((a, b) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)));
  const indice = new Map(meses.map((m, i) => [m, i]));
  const etapas = new Map<string, { codigo: string; etapa: string; pedidos: Set<string>; valores: number[]; centavos: number }>();
  const totalPorMes = meses.map(() => 0);
  let centavos = 0;

  for (const p of parcelas) {
    pedidos.add(p.pedidoId);
    centavos += p.centavos;
    porSituacao[p.situacao].centavos += p.centavos;
    pedidosDaSituacao.get(p.situacao)!.add(p.pedidoId);
    const i = indice.get(p.previsao ? p.previsao.slice(0, 7) : null)!;
    const e = etapas.get(p.etapaCodigo) ?? { codigo: p.etapaCodigo, etapa: p.etapa, pedidos: new Set<string>(), valores: meses.map(() => 0), centavos: 0 };
    e.pedidos.add(p.pedidoId);
    e.valores[i]! += p.centavos;
    e.centavos += p.centavos;
    etapas.set(p.etapaCodigo, e);
    totalPorMes[i]! += p.centavos;
  }
  for (const s of ORDEM_DAS_SITUACOES) porSituacao[s].pedidos = pedidosDaSituacao.get(s)!.size;

  return {
    total: { pedidos: pedidos.size, parcelas: parcelas.length, centavos },
    porSituacao,
    meses,
    porEtapa: [...etapas.values()]
      .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }))
      .map((e) => ({ codigo: e.codigo, etapa: e.etapa, pedidos: e.pedidos.size, valores: e.valores, centavos: e.centavos })),
    totalPorMes,
  };
}

/** O rótulo da coluna do mês da previsão. */
export const rotuloDoMesDaPrevisao = (m: string | null) => (m ? formatarCompetencia(m) : "Sem previsão");

const COLUNAS_DAS_PARCELAS: ColunaDaTabela[] = [
  { nome: "Situação", tipo: "texto", largura: 24 },
  { nome: "Etapa", tipo: "texto", largura: 20 },
  { nome: "Cliente", tipo: "texto", largura: 36 },
  { nome: "Pedido", tipo: "texto", largura: 12 },
  { nome: "Parcela", tipo: "texto", largura: 9 },
  { nome: "Data de inclusão", tipo: "data" },
  { nome: "Data de vencimento", tipo: "data" },
  { nome: "Previsão de faturamento", tipo: "data" },
  { nome: "Valor da parcela", tipo: "reais", largura: 16 },
];

/** As parcelas numa Tabela do Excel: uma linha por parcela, sem subtotal (quem quiser soma, filtra). */
export function abaDasParcelas(parcelas: readonly ParcelaAFaturar[]): AbaDaTabela {
  return {
    aba: "Parcelas",
    tabela: "PedidosAFaturar",
    colunas: COLUNAS_DAS_PARCELAS,
    linhas: parcelas.map((p) => [ROTULO_DA_SITUACAO[p.situacao], p.etapa, p.cliente, p.numero, p.parcela, p.inclusao, p.vencimento, p.previsao, p.centavos]),
    semLinhas: "Nenhum pedido a faturar neste recorte.",
  };
}

/** O quadro etapa × mês da previsão, com o total de cada etapa. */
export function abaDoResumoDosPedidos(r: ResumoDosPedidos): AbaDaTabela {
  return {
    aba: "Por etapa e mês",
    tabela: "PedidosPorEtapaEMes",
    colunas: [
      { nome: "Etapa", tipo: "texto", largura: 24 },
      { nome: "Pedidos", tipo: "inteiro" },
      ...r.meses.map((m): ColunaDaTabela => ({ nome: rotuloDoMesDaPrevisao(m), tipo: "reais" })),
      { nome: "Total a faturar", tipo: "reais", largura: 16 },
    ],
    linhas: r.porEtapa.map((e) => [e.etapa, e.pedidos, ...e.valores, e.centavos]),
    semLinhas: "Nenhum pedido a faturar neste recorte.",
  };
}

/** A tabela das parcelas para o CSV (a mesma da aba "Parcelas"). */
export function tabelaDasParcelas(parcelas: readonly ParcelaAFaturar[]) {
  const aba = abaDasParcelas(parcelas);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

const reais = (centavos: number) => formatarReaisDeCentavos(centavos).replace(/ /g, " ");

/** O PDF: os filtros, o quadro por etapa e as parcelas, com o total geral. */
export function blocosDosPedidos(parcelas: readonly ParcelaAFaturar[], r: ResumoDosPedidos, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Pedidos a faturar" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Total a faturar", `${reais(r.total.centavos)} (${r.total.pedidos} ${r.total.pedidos === 1 ? "pedido" : "pedidos"})`],
        ...ORDEM_DAS_SITUACOES.map((s): [string, string] => [ROTULO_DA_SITUACAO[s], reais(r.porSituacao[s].centavos)]),
      ],
    },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Por etapa e mês da previsão" },
    {
      tipo: "tabela",
      colunas: [{ titulo: "Etapa", peso: 3 }, ...r.meses.map((m) => ({ titulo: rotuloDoMesDaPrevisao(m), peso: 2, direita: true })), { titulo: "Total", peso: 2, direita: true }],
      linhas: [
        ...r.porEtapa.map((e) => ({ celulas: [e.etapa, ...e.valores.map(reais), reais(e.centavos)] })),
        { celulas: ["Total a faturar", ...r.totalPorMes.map(reais), reais(r.total.centavos)], negrito: true },
      ],
    },
    { tipo: "titulo", texto: "Parcelas" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Situação", peso: 3 },
        { titulo: "Etapa", peso: 2.5 },
        { titulo: "Cliente", peso: 5 },
        { titulo: "Pedido", peso: 1.5 },
        { titulo: "Parcela", peso: 1.2 },
        { titulo: "Inclusão", peso: 1.8 },
        { titulo: "Vencimento", peso: 1.8 },
        { titulo: "Previsão", peso: 1.8 },
        { titulo: "Valor", peso: 2.2, direita: true },
      ],
      linhas: [
        ...parcelas.map((p) => ({
          celulas: [ROTULO_DA_SITUACAO[p.situacao], p.etapa, p.cliente, p.numero, p.parcela, diaPorExtenso(p.inclusao), diaPorExtenso(p.vencimento), diaPorExtenso(p.previsao), reais(p.centavos)],
        })),
        { celulas: ["Total geral", "", "", "", "", "", "", "", reais(r.total.centavos)], negrito: true },
      ],
    },
  ];
}

// ─── Faturamento do mês ──────────────────────────────────────────────────────

export type TipoDaNotaEmitida = "NFE" | "NFCE" | "NFSE";
export const TIPOS_DO_FATURAMENTO: readonly TipoDaNotaEmitida[] = ["NFE", "NFSE", "NFCE"];
export const ROTULO_DO_TIPO: Record<TipoDaNotaEmitida, string> = { NFE: "NF-e", NFCE: "NFC-e", NFSE: "NFS-e" };

/** O período é a emissão da nota, em dias "AAAA-MM-DD" (desde 09/12/2026, MEL-1291; era a competência, por mês). */
export type FiltrosDoFaturamento = { tipo: TipoDaNotaEmitida | null; de: string; ate: string };

/**
 * Os filtros do endereço. Sem período, o mês passado: o fechamento é feito
 * depois que o mês acaba, como o modelo ("fechamento do faturamento de novembro",
 * aberto em dezembro). O endereço antigo, por mês, abre o mês inteiro.
 */
export function lerFiltrosDoFaturamento(p: Record<string, string | undefined>, hojeKey: string): FiltrosDoFaturamento {
  const { de, ate } = lerPeriodoEmDias(p, periodoDoAtalho("Mês passado", hojeKey));
  return {
    tipo: (TIPOS_DO_FATURAMENTO as readonly string[]).includes(p.tipo ?? "") ? (p.tipo as TipoDaNotaEmitida) : null,
    de,
    ate,
  };
}

export function paramsDoFaturamento(f: FiltrosDoFaturamento, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.tipo) q.set("tipo", f.tipo);
  q.set("de", f.de);
  q.set("ate", f.ate);
  return q;
}

export type NotaDoFaturamento = {
  id: string;
  tipo: TipoDaNotaEmitida;
  numero: string;
  serie: string | null;
  emissao: string;
  cliente: string | null;
  /** Os CFOPs da nota ("5101,5102"), quando o XML os deu; nulo é "não se sabe". */
  cfops: string | null;
  situacao: "AUTORIZADA" | "CANCELADA";
  /** Nulo na nota que chegou sem valor (a linha parcial do índice do SPED). */
  centavos: number | null;
};

/**
 * A nota é de entrada quando o primeiro CFOP começa por 1, 2 ou 3 — a
 * devolução que a própria empresa emite. Sem CFOP (NFS-e, nota sem XML), é de
 * saída.
 */
export function ehEntrada(cfops: string | null): boolean {
  const primeiro = cfops?.split(",")[0]?.trim() ?? "";
  return /^[123]\d{3}$/.test(primeiro);
}

/** "5101,6101" → "5.101, 6.101", como o Omie escreve. */
export function cfopsPorExtenso(cfops: string | null): string {
  if (!cfops) return "";
  return cfops
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (/^\d{4}$/.test(c) ? `${c[0]}.${c.slice(1)}` : c))
    .join(", ");
}

export type LinhaDoFaturamento = NotaDoFaturamento & {
  entrada: boolean;
  /** O valor com o sinal do fechamento: a entrada subtrai. */
  centavosNoTotal: number;
};

export type Faturamento = {
  linhas: LinhaDoFaturamento[];
  saidas: { n: number; centavos: number };
  entradas: { n: number; centavos: number };
  /** Saídas menos entradas — o "Total geral" do modelo. */
  total: number;
  canceladas: number;
  /** Notas autorizadas sem valor no acervo (contam zero no total). */
  semValor: number;
};

/**
 * O fechamento: só as notas autorizadas, da mais antiga para a mais nova, como
 * o modelo. A cancelada não é faturamento: sai da lista e só é contada.
 */
export function montarFaturamento(notas: readonly NotaDoFaturamento[]): Faturamento {
  const f: Faturamento = { linhas: [], saidas: { n: 0, centavos: 0 }, entradas: { n: 0, centavos: 0 }, total: 0, canceladas: 0, semValor: 0 };
  for (const n of notas) {
    if (n.situacao === "CANCELADA") {
      f.canceladas += 1;
      continue;
    }
    const entrada = ehEntrada(n.cfops);
    const valor = Math.abs(n.centavos ?? 0);
    if (n.centavos === null) f.semValor += 1;
    const grupo = entrada ? f.entradas : f.saidas;
    grupo.n += 1;
    grupo.centavos += valor;
    f.linhas.push({ ...n, entrada, centavosNoTotal: entrada ? -valor : valor });
  }
  f.linhas.sort(
    (a, b) => a.emissao.localeCompare(b.emissao) || a.tipo.localeCompare(b.tipo) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }) || a.id.localeCompare(b.id)
  );
  f.total = f.saidas.centavos - f.entradas.centavos;
  return f;
}

export const nomeDaNota = (n: Pick<NotaDoFaturamento, "tipo" | "numero" | "serie">) => `${ROTULO_DO_TIPO[n.tipo]} ${n.numero}${n.serie ? `/${n.serie}` : ""}`;

export function abaDoFaturamento(f: Faturamento): AbaDaTabela {
  return {
    aba: "Faturamento",
    tabela: "FaturamentoDoMes",
    colunas: [
      { nome: "Data de emissão", tipo: "data" },
      { nome: "Tipo", tipo: "texto", largura: 8 },
      { nome: "Nota fiscal", tipo: "texto", largura: 14 },
      { nome: "Cliente", tipo: "texto", largura: 40 },
      { nome: "CFOP", tipo: "texto", largura: 16 },
      { nome: "Operação", tipo: "texto", largura: 12 },
      { nome: "Total da nota fiscal", tipo: "reais", largura: 18 },
    ],
    linhas: f.linhas.map((l) => [
      l.emissao,
      ROTULO_DO_TIPO[l.tipo],
      `${l.numero}${l.serie ? `/${l.serie}` : ""}`,
      l.cliente,
      cfopsPorExtenso(l.cfops),
      l.entrada ? "Entrada" : "Saída",
      l.centavosNoTotal,
    ]),
    semLinhas: "Nenhuma nota autorizada neste período.",
  };
}

export function tabelaDoFaturamento(f: Faturamento) {
  const aba = abaDoFaturamento(f);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

export function blocosDoFaturamento(f: Faturamento, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Faturamento do mês" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Notas de saída", `${f.saidas.n} - ${reais(f.saidas.centavos)}`],
        ["Notas de entrada (devoluções)", `${f.entradas.n} - ${reais(-f.entradas.centavos)}`],
        ["Total geral", reais(f.total)],
        ["Canceladas (fora do total)", String(f.canceladas)],
      ],
    },
    { tipo: "espaco" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Emissão", peso: 1.6 },
        { titulo: "Nota fiscal", peso: 2.2 },
        { titulo: "Cliente", peso: 6 },
        { titulo: "CFOP", peso: 2 },
        { titulo: "Total da nota", peso: 2.2, direita: true },
      ],
      linhas: [
        ...f.linhas.map((l) => ({ celulas: [diaPorExtenso(l.emissao), nomeDaNota(l), l.cliente ?? "", cfopsPorExtenso(l.cfops), reais(l.centavosNoTotal)] })),
        { celulas: ["Total geral", "", "", "", reais(f.total)], negrito: true },
      ],
    },
  ];
}
