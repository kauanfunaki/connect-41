// O relatório pronto "Notas de compra" (09/12/2026, MEL-1291, retorno do BPO
// no CHA-21): as notas de entrada que a empresa recebeu no Omie, uma por
// linha, por data e fornecedor, com o total por fornecedor. Lê o mesmo espelho
// dos recebimentos de NF-e (FUN-1264) que as Notas a receber e as Compras por
// categoria — que agrupa por categoria, item a item; aqui é a nota inteira.
//
// O que entra: a nota com emissão no período. A situação padrão é a das
// recebidas (concluídas no Omie), e o Filtros mostra as a conferir, as
// devolvidas, as canceladas ou todas. O valor é o da nota; sem ele, a soma dos
// itens que o recebimento não ignora.
//
// Puro.

import { formatarReaisDeCentavos } from "@/lib/format";
import {
  ROTULO_DA_SITUACAO_DO_RECEBIMENTO,
  SITUACOES_DO_RECEBIMENTO,
  rotuloDaEtapa,
  type Recebimento,
  type SituacaoDoRecebimento,
} from "@/lib/integracoes/omie/recebimentos";
import type { AbaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { BlocoDoPdf } from "@/lib/dp2/tabelaPdf";
import { nomeDaCategoria } from "./comprasPorCategoria";
import { diaPorExtenso } from "./prontosDoBpo";
import { documentoPorExtenso } from "./notasEmitidas";
import { lerPeriodoEmDias, noPeriodo, periodoDoAtalho, porNoEndereco } from "./periodoDosProntos";

export type NotaDeCompra = {
  id: string;
  /** "AAAA-MM-DD". */
  emissao: string;
  /** "4101/1": o número e a série. */
  nota: string;
  fornecedor: string;
  /** O CNPJ ou CPF do fornecedor, só os dígitos. */
  documento: string | null;
  fornecedorChave: string;
  situacao: SituacaoDoRecebimento;
  etapa: string | null;
  recebidaEm: string | null;
  categoriaCodigo: string | null;
  categoria: string;
  /** Os itens que entram no recebimento (sem os ignorados). */
  itens: number;
  centavos: number;
};

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** A chave do fornecedor: o documento; sem ele, "n:" e o nome sem acento nem caixa. */
export function chaveDoFornecedor(n: Pick<Recebimento, "fornecedor" | "documento">): string {
  const doc = (n.documento ?? "").replace(/\D/g, "");
  return doc || `n:${semAcento(n.fornecedor)}`.slice(0, 120);
}

/** As notas do espelho como linhas do relatório; a nota sem emissão fica de fora (não cai em dia nenhum). */
export function notasDeCompra(recebimentos: readonly Recebimento[], nomes: ReadonlyMap<string, string>): NotaDeCompra[] {
  const saida: NotaDeCompra[] = [];
  for (const n of recebimentos) {
    if (!n.emissao) continue;
    const itens = n.itens.filter((i) => !i.ignorado);
    const somaDosItens = itens.reduce((s, i) => s + (i.valor ?? (i.quantidade !== null && i.precoUnitario !== null ? i.quantidade * i.precoUnitario : 0)), 0);
    saida.push({
      id: n.id,
      emissao: n.emissao,
      nota: `${n.numero}${n.serie ? `/${n.serie}` : ""}`,
      fornecedor: n.fornecedor,
      documento: n.documento,
      fornecedorChave: chaveDoFornecedor(n),
      situacao: n.situacao,
      etapa: n.etapa,
      recebidaEm: n.recebidaEm,
      categoriaCodigo: n.categoria,
      categoria: nomeDaCategoria(n.categoria, nomes),
      itens: itens.length,
      centavos: Math.round((n.valor ?? somaDosItens) * 100),
    });
  }
  return saida;
}

// ─── Os filtros ──────────────────────────────────────────────────────────────

/** "todas" no Filtros; o padrão (sem parâmetro) é "concluido", as recebidas. */
export type SituacaoNoFiltro = SituacaoDoRecebimento | "todas";
export const SITUACAO_PADRAO_DAS_COMPRAS: SituacaoDoRecebimento = "concluido";

export type FiltrosDasNotasDeCompra = {
  situacao: SituacaoNoFiltro;
  /** A chave do fornecedor, ou `null` (todos). */
  fornecedor: string | null;
  /** A emissão, em dias "AAAA-MM-DD". */
  de: string;
  ate: string;
};

function fornecedorValido(v: string | undefined): string | null {
  if (!v || v.length > 120) return null;
  if (/^\d{11}$|^\d{14}$/.test(v)) return v;
  if (v.startsWith("n:") && v.length > 2) {
    for (const c of v) if (c < " " || c === "\u007f") return null;
    return v;
  }
  return null;
}

/** Os filtros do endereço. Sem período, este ano (como as Compras por categoria). */
export function lerFiltrosDasNotasDeCompra(p: Record<string, string | undefined>, hojeKey: string): FiltrosDasNotasDeCompra {
  const { de, ate } = lerPeriodoEmDias(p, periodoDoAtalho("Este ano", hojeKey));
  const situacao: SituacaoNoFiltro =
    p.situacao === "todas" ? "todas" : ((SITUACOES_DO_RECEBIMENTO as readonly string[]).includes(p.situacao ?? "") ? (p.situacao as SituacaoDoRecebimento) : SITUACAO_PADRAO_DAS_COMPRAS);
  return { situacao, fornecedor: fornecedorValido(p.fornecedor), de, ate };
}

export function paramsDasNotasDeCompra(f: FiltrosDasNotasDeCompra, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.situacao !== SITUACAO_PADRAO_DAS_COMPRAS) q.set("situacao", f.situacao);
  if (f.fornecedor) q.set("fornecedor", f.fornecedor);
  return porNoEndereco(q, f);
}

export function filtrarNotasDeCompra(notas: readonly NotaDeCompra[], f: FiltrosDasNotasDeCompra): NotaDeCompra[] {
  return notas.filter(
    (n) => noPeriodo(n.emissao, f) && (f.situacao === "todas" || n.situacao === f.situacao) && (!f.fornecedor || n.fornecedorChave === f.fornecedor)
  );
}

/** Por data de emissão, fornecedor e número, como a lista do Omie. */
export function ordenarNotasDeCompra(notas: readonly NotaDeCompra[]): NotaDeCompra[] {
  return [...notas].sort(
    (a, b) =>
      a.emissao.localeCompare(b.emissao) ||
      a.fornecedor.localeCompare(b.fornecedor, "pt-BR") ||
      a.nota.localeCompare(b.nota, "pt-BR", { numeric: true }) ||
      a.id.localeCompare(b.id)
  );
}

// ─── O resumo ────────────────────────────────────────────────────────────────

export type LinhaDoFornecedor = { chave: string; fornecedor: string; documento: string | null; notas: number; itens: number; ultima: string; centavos: number };

export type ResumoDasNotasDeCompra = {
  total: { notas: number; itens: number; fornecedores: number; centavos: number };
  /** Um fornecedor por linha, do que mais vendeu para o que menos. */
  porFornecedor: LinhaDoFornecedor[];
};

export function resumirNotasDeCompra(notas: readonly NotaDeCompra[]): ResumoDasNotasDeCompra {
  const porChave = new Map<string, LinhaDoFornecedor>();
  let centavos = 0;
  let itens = 0;
  for (const n of notas) {
    const f = porChave.get(n.fornecedorChave) ?? { chave: n.fornecedorChave, fornecedor: n.fornecedor, documento: n.documento, notas: 0, itens: 0, ultima: n.emissao, centavos: 0 };
    f.notas += 1;
    f.itens += n.itens;
    f.centavos += n.centavos;
    if (n.emissao > f.ultima) f.ultima = n.emissao;
    porChave.set(n.fornecedorChave, f);
    centavos += n.centavos;
    itens += n.itens;
  }
  const porFornecedor = [...porChave.values()].sort((a, b) => b.centavos - a.centavos || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"));
  return { total: { notas: notas.length, itens, fornecedores: porFornecedor.length, centavos }, porFornecedor };
}

/** Quantas notas cada situação tem no período (o `n` das opções do Filtros). */
export function contarPorSituacao(notas: readonly NotaDeCompra[]): Record<SituacaoDoRecebimento, number> {
  const n = Object.fromEntries(SITUACOES_DO_RECEBIMENTO.map((s) => [s, 0])) as Record<SituacaoDoRecebimento, number>;
  for (const x of notas) n[x.situacao] += 1;
  return n;
}

/** As opções do Filtros › Fornecedor: os do período, por nome, com quantas notas. */
export function fornecedoresDasNotas(notas: readonly NotaDeCompra[]): { chave: string; nome: string; n: number }[] {
  const m = new Map<string, { chave: string; nome: string; n: number }>();
  for (const x of notas) {
    const f = m.get(x.fornecedorChave) ?? { chave: x.fornecedorChave, nome: x.fornecedor, n: 0 };
    f.n += 1;
    m.set(x.fornecedorChave, f);
  }
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export const rotuloDaSituacaoNoFiltro = (s: SituacaoNoFiltro) => (s === "todas" ? "Todas" : ROTULO_DA_SITUACAO_DO_RECEBIMENTO[s]);

// ─── Excel, CSV e PDF ────────────────────────────────────────────────────────

export function abaDasNotasDeCompra(notas: readonly NotaDeCompra[]): AbaDaTabela {
  return {
    aba: "Notas",
    tabela: "NotasDeCompra",
    colunas: [
      { nome: "Data de emissão", tipo: "data" },
      { nome: "Nota fiscal", tipo: "texto", largura: 12 },
      { nome: "Fornecedor", tipo: "texto", largura: 40 },
      { nome: "CNPJ/CPF", tipo: "texto", largura: 20 },
      { nome: "Situação", tipo: "texto", largura: 14 },
      { nome: "Etapa", tipo: "texto", largura: 10 },
      { nome: "Recebida em", tipo: "data" },
      { nome: "Categoria da compra", tipo: "texto", largura: 32 },
      { nome: "Itens", tipo: "inteiro" },
      { nome: "Valor da nota", tipo: "reais", largura: 16 },
    ],
    linhas: notas.map((n) => [
      n.emissao,
      n.nota,
      n.fornecedor,
      documentoPorExtenso(n.documento),
      ROTULO_DA_SITUACAO_DO_RECEBIMENTO[n.situacao],
      rotuloDaEtapa(n.etapa),
      n.recebidaEm,
      n.categoria,
      n.itens,
      n.centavos,
    ]),
    semLinhas: "Nenhuma nota de compra neste recorte.",
  };
}

export function abaDosFornecedores(r: ResumoDasNotasDeCompra): AbaDaTabela {
  return {
    aba: "Por fornecedor",
    tabela: "ComprasPorFornecedor",
    colunas: [
      { nome: "Fornecedor", tipo: "texto", largura: 40 },
      { nome: "CNPJ/CPF", tipo: "texto", largura: 20 },
      { nome: "Notas", tipo: "inteiro" },
      { nome: "Itens", tipo: "inteiro" },
      { nome: "Última emissão", tipo: "data" },
      { nome: "Total", tipo: "reais", largura: 16 },
    ],
    linhas: r.porFornecedor.map((f) => [f.fornecedor, documentoPorExtenso(f.documento), f.notas, f.itens, f.ultima, f.centavos]),
    semLinhas: "Nenhuma nota de compra neste recorte.",
  };
}

export function tabelaDasNotasDeCompra(notas: readonly NotaDeCompra[]) {
  const aba = abaDasNotasDeCompra(notas);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

const reais = (centavos: number) => formatarReaisDeCentavos(centavos);

export function blocosDasNotasDeCompra(notas: readonly NotaDeCompra[], r: ResumoDasNotasDeCompra, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Notas de compra" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Total das notas", reais(r.total.centavos)],
        ["Notas", String(r.total.notas)],
        ["Fornecedores", String(r.total.fornecedores)],
      ],
    },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Por fornecedor" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Fornecedor", peso: 5 },
        { titulo: "CNPJ/CPF", peso: 2.6 },
        { titulo: "Notas", peso: 1.2, direita: true },
        { titulo: "Última emissão", peso: 1.8 },
        { titulo: "Total", peso: 2.2, direita: true },
      ],
      linhas: [
        ...r.porFornecedor.map((f) => ({ celulas: [f.fornecedor, documentoPorExtenso(f.documento), String(f.notas), diaPorExtenso(f.ultima), reais(f.centavos)] })),
        { celulas: ["Total geral", "", String(r.total.notas), "", reais(r.total.centavos)], negrito: true },
      ],
    },
    { tipo: "titulo", texto: "Notas" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Emissão", peso: 1.6 },
        { titulo: "Nota", peso: 1.4 },
        { titulo: "Fornecedor", peso: 5 },
        { titulo: "Situação", peso: 1.8 },
        { titulo: "Categoria", peso: 3 },
        { titulo: "Itens", peso: 1, direita: true },
        { titulo: "Valor", peso: 2.2, direita: true },
      ],
      linhas: [
        ...notas.map((n) => ({
          celulas: [diaPorExtenso(n.emissao), n.nota, n.fornecedor, ROTULO_DA_SITUACAO_DO_RECEBIMENTO[n.situacao], n.categoria, String(n.itens), reais(n.centavos)],
        })),
        { celulas: ["Total geral", "", "", "", "", "", reais(r.total.centavos)], negrito: true },
      ],
    },
  ];
}
