// O relatório pronto "Produtos e estoque" (09/12/2026, MEL-1291, retorno do
// BPO no CHA-21): a posição de estoque por produto — saldo, mínimo, custo
// médio (o CMC do Omie) e valor em estoque —, com o que está abaixo do mínimo
// e o filtro por local. Lê o espelho do Estoque do cliente (`estoqueServidor.ts`),
// a última leitura do Omie; não chama o Omie.
//
// Não tem período: a posição é a da última leitura (a data aparece na tela e
// no arquivo). O cálculo do produto — somar os locais, o CMC médio pelos
// saldos, a situação — é o da tela Posição (`juntarPorProduto`,
// `situacaoDoProduto`), para os dois números baterem.
//
// Puro.

import { formatarReaisDeCentavos } from "@/lib/format";
import {
  juntarPorProduto,
  linhasDoLocal,
  saldoZerado,
  situacaoDoProduto,
  valorEmEstoque,
  type LinhaDoEspelho,
  type LocalDoEstoque,
  type SituacaoDoProduto,
} from "@/lib/integracoes/omie/estoque";
import type { AbaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { BlocoDoPdf } from "@/lib/dp2/tabelaPdf";

export const ROTULO_DA_SITUACAO_DO_PRODUTO: Record<SituacaoDoProduto, string> = {
  negativo: "Saldo negativo",
  "abaixo-do-minimo": "Abaixo do mínimo",
  ok: "Em dia",
};

export type ProdutoDoRelatorio = {
  id: string;
  codigo: string;
  descricao: string;
  familia: string | null;
  unidade: string | null;
  saldo: number | null;
  estoqueMinimo: number | null;
  /** O custo médio (CMC do Omie), em reais. */
  cmc: number | null;
  /** Saldo × CMC, em centavos; nulo sem saldo positivo ou sem CMC. */
  valorCentavos: number | null;
  situacao: SituacaoDoProduto;
  /** Os locais em que o produto tem linha, pelo nome. */
  locais: string[];
};

// ─── Os filtros ──────────────────────────────────────────────────────────────

export type RecorteDoEstoque = "abaixo-do-minimo" | "negativo" | "com-saldo" | "zerado";
export const RECORTES_DO_ESTOQUE: readonly RecorteDoEstoque[] = ["abaixo-do-minimo", "negativo", "com-saldo", "zerado"];
export const ROTULO_DO_RECORTE: Record<RecorteDoEstoque, string> = {
  "abaixo-do-minimo": "Abaixo do mínimo",
  negativo: "Saldo negativo",
  "com-saldo": "Com saldo",
  zerado: "Sem saldo",
};

/** Família vazia no filtro (o produto sem família no cadastro). */
export const SEM_FAMILIA = "sem";

export type FiltrosDoEstoque = {
  /** O id do local no Omie, ou `null` (todos). */
  local: string | null;
  recorte: RecorteDoEstoque | null;
  /** O nome da família, `SEM_FAMILIA` ou `null` (todas). */
  familia: string | null;
};

/** Os filtros do endereço. O local só vale se a empresa o tem. */
export function lerFiltrosDoEstoque(p: Record<string, string | undefined>, locais: readonly Pick<LocalDoEstoque, "id">[]): FiltrosDoEstoque {
  const familia = p.familia && p.familia.length <= 80 && ![...p.familia].some((c) => c < " ") ? p.familia : null;
  return {
    local: p.local && locais.some((l) => l.id === p.local) ? p.local : null,
    recorte: (RECORTES_DO_ESTOQUE as readonly string[]).includes(p.recorte ?? "") ? (p.recorte as RecorteDoEstoque) : null,
    familia,
  };
}

export function paramsDoEstoque(f: FiltrosDoEstoque, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.local) q.set("local", f.local);
  if (f.recorte) q.set("recorte", f.recorte);
  if (f.familia) q.set("familia", f.familia);
  return q;
}

/** O nome do local: a descrição do Omie, ou o id. */
export const nomeDoLocal = (id: string, locais: readonly LocalDoEstoque[]) => locais.find((l) => l.id === id)?.descricao ?? `Local ${id}`;

/**
 * Os produtos do local escolhido (ou de todos, somados), na ordem da
 * descrição, como a tela Posição.
 */
export function produtosDoRelatorio(linhas: readonly LinhaDoEspelho[], locais: readonly LocalDoEstoque[], local: string | null): ProdutoDoRelatorio[] {
  return juntarPorProduto(linhasDoLocal(linhas, local)).map((p) => {
    const valor = valorEmEstoque(p);
    return {
      id: p.id,
      codigo: p.codigo,
      descricao: p.descricao,
      familia: p.familia,
      unidade: p.unidade,
      saldo: p.saldo,
      estoqueMinimo: p.estoqueMinimo,
      cmc: p.cmc,
      valorCentavos: valor === null ? null : Math.round(valor * 100),
      situacao: situacaoDoProduto(p),
      locais: p.porLocal.map((l) => nomeDoLocal(l.local, locais)),
    };
  });
}

function casaComORecorte(p: ProdutoDoRelatorio, recorte: RecorteDoEstoque | null): boolean {
  if (recorte === "abaixo-do-minimo" || recorte === "negativo") return p.situacao === recorte;
  if (recorte === "com-saldo") return p.saldo !== null && p.saldo > 0;
  if (recorte === "zerado") return saldoZerado(p);
  return true;
}

/** O recorte e a família (o local já veio em `produtosDoRelatorio`). */
export function filtrarProdutos(produtos: readonly ProdutoDoRelatorio[], f: Pick<FiltrosDoEstoque, "recorte" | "familia">): ProdutoDoRelatorio[] {
  return produtos.filter((p) => casaComORecorte(p, f.recorte) && (!f.familia || (f.familia === SEM_FAMILIA ? !p.familia : p.familia === f.familia)));
}

// ─── O resumo ────────────────────────────────────────────────────────────────

export type ResumoDoRelatorioDeEstoque = {
  produtos: number;
  comSaldo: number;
  abaixoDoMinimo: number;
  negativos: number;
  /** O valor em estoque, em centavos. */
  valorCentavos: number;
};

export function resumirProdutos(produtos: readonly ProdutoDoRelatorio[]): ResumoDoRelatorioDeEstoque {
  const r: ResumoDoRelatorioDeEstoque = { produtos: produtos.length, comSaldo: 0, abaixoDoMinimo: 0, negativos: 0, valorCentavos: 0 };
  for (const p of produtos) {
    if (p.saldo !== null && p.saldo > 0) r.comSaldo += 1;
    if (p.situacao === "abaixo-do-minimo") r.abaixoDoMinimo += 1;
    if (p.situacao === "negativo") r.negativos += 1;
    r.valorCentavos += p.valorCentavos ?? 0;
  }
  return r;
}

/** Quantos produtos cada recorte mostraria (o `n` das opções do Filtros). */
export function contarRecortes(produtos: readonly ProdutoDoRelatorio[]): Record<RecorteDoEstoque, number> {
  const n = { "abaixo-do-minimo": 0, negativo: 0, "com-saldo": 0, zerado: 0 };
  for (const p of produtos) for (const r of RECORTES_DO_ESTOQUE) if (casaComORecorte(p, r)) n[r] += 1;
  return n;
}

/** As famílias dos produtos, por nome, com quantos (o produto sem família por último). */
export function familiasDosProdutos(produtos: readonly ProdutoDoRelatorio[]): { valor: string; nome: string; n: number }[] {
  const m = new Map<string, { valor: string; nome: string; n: number }>();
  for (const p of produtos) {
    const k = p.familia ?? SEM_FAMILIA;
    const f = m.get(k) ?? { valor: k, nome: p.familia ?? "Sem família", n: 0 };
    f.n += 1;
    m.set(k, f);
  }
  return [...m.values()].sort((a, b) => (a.valor === SEM_FAMILIA ? 1 : b.valor === SEM_FAMILIA ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
}

export type LinhaDoLocal = { id: string; local: string; produtos: number; comSaldo: number; abaixoDoMinimo: number; valorCentavos: number };

/** Por local: os produtos, os com saldo, os abaixo do mínimo e o valor, na ordem dos locais (o padrão primeiro). */
export function resumoDosLocais(linhas: readonly LinhaDoEspelho[], locais: readonly LocalDoEstoque[]): LinhaDoLocal[] {
  const ids = [...new Set(linhas.map((l) => l.local))];
  const ordem = new Map(locais.map((l, i) => [l.id, i]));
  return ids
    .sort((a, b) => (ordem.get(a) ?? Infinity) - (ordem.get(b) ?? Infinity) || a.localeCompare(b))
    .map((id) => {
      const r = resumirProdutos(produtosDoRelatorio(linhas, locais, id));
      return { id, local: nomeDoLocal(id, locais), produtos: r.produtos, comSaldo: r.comSaldo, abaixoDoMinimo: r.abaixoDoMinimo + r.negativos, valorCentavos: r.valorCentavos };
    });
}

// ─── Excel, CSV e PDF ────────────────────────────────────────────────────────

export function abaDosProdutos(produtos: readonly ProdutoDoRelatorio[]): AbaDaTabela {
  return {
    aba: "Posição",
    tabela: "PosicaoDeEstoque",
    colunas: [
      { nome: "Código", tipo: "texto", largura: 16 },
      { nome: "Descrição", tipo: "texto", largura: 44 },
      { nome: "Família", tipo: "texto", largura: 24 },
      { nome: "Unidade", tipo: "texto", largura: 8 },
      { nome: "Locais", tipo: "texto", largura: 28 },
      { nome: "Saldo", tipo: "decimal" },
      { nome: "Estoque mínimo", tipo: "decimal" },
      { nome: "Custo médio (CMC)", tipo: "decimal", largura: 16 },
      { nome: "Valor em estoque", tipo: "reais", largura: 18 },
      { nome: "Situação", tipo: "texto", largura: 18 },
    ],
    linhas: produtos.map((p) => [
      p.codigo,
      p.descricao,
      p.familia,
      p.unidade,
      p.locais.join(", "),
      p.saldo,
      p.estoqueMinimo,
      p.cmc,
      p.valorCentavos,
      ROTULO_DA_SITUACAO_DO_PRODUTO[p.situacao],
    ]),
    semLinhas: "Nenhum produto neste recorte.",
  };
}

export function abaDosLocais(locais: readonly LinhaDoLocal[]): AbaDaTabela {
  return {
    aba: "Por local",
    tabela: "EstoquePorLocal",
    colunas: [
      { nome: "Local", tipo: "texto", largura: 32 },
      { nome: "Produtos", tipo: "inteiro" },
      { nome: "Com saldo", tipo: "inteiro" },
      { nome: "Abaixo do mínimo", tipo: "inteiro" },
      { nome: "Valor em estoque", tipo: "reais", largura: 18 },
    ],
    linhas: locais.map((l) => [l.local, l.produtos, l.comSaldo, l.abaixoDoMinimo, l.valorCentavos]),
    semLinhas: "Nenhum local com produto.",
  };
}

export function tabelaDosProdutos(produtos: readonly ProdutoDoRelatorio[]) {
  const aba = abaDosProdutos(produtos);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

const reais = (centavos: number) => formatarReaisDeCentavos(centavos);
const NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const numero = (n: number | null) => (n === null ? "" : NUMERO.format(n));
const cmc = (n: number | null) => (n === null ? "" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(n));

export function blocosDosProdutos(produtos: readonly ProdutoDoRelatorio[], r: ResumoDoRelatorioDeEstoque, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Produtos e estoque" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Valor em estoque", reais(r.valorCentavos)],
        ["Produtos", `${r.produtos} (${r.comSaldo} com saldo)`],
        ["Abaixo do mínimo", String(r.abaixoDoMinimo)],
        ["Saldo negativo", String(r.negativos)],
      ],
    },
    { tipo: "espaco" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Código", peso: 1.8 },
        { titulo: "Descrição", peso: 5 },
        { titulo: "Família", peso: 2.4 },
        { titulo: "Saldo", peso: 1.6, direita: true },
        { titulo: "Mínimo", peso: 1.4, direita: true },
        { titulo: "CMC", peso: 1.6, direita: true },
        { titulo: "Valor", peso: 2, direita: true },
        { titulo: "Situação", peso: 2 },
      ],
      linhas: [
        ...produtos.map((p) => ({
          celulas: [
            p.codigo,
            p.descricao,
            p.familia ?? "",
            `${numero(p.saldo)}${p.saldo !== null && p.unidade ? ` ${p.unidade}` : ""}`,
            numero(p.estoqueMinimo),
            cmc(p.cmc),
            p.valorCentavos === null ? "" : reais(p.valorCentavos),
            ROTULO_DA_SITUACAO_DO_PRODUTO[p.situacao],
          ],
        })),
        { celulas: ["Total", "", "", "", "", "", reais(r.valorCentavos), ""], negrito: true },
      ],
    },
  ];
}
