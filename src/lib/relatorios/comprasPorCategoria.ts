// O relatório pronto "Compras por categoria" (08/12/2026, MEL-1150, ponto 2,
// FUN-1230; módulo 5 do plano do BPO): o quarto modelo que o BPO abre no Omie,
// que tinha ficado de fora por pedir os itens das notas de entrada. Agora o
// Connect lê os recebimentos de NF-e (`recebimentosServidor.ts`).
//
// O modelo: uma linha por item da nota de entrada (data de emissão, nota,
// fornecedor, produto, categoria, quantidade, valor unitário e total), uma aba
// por categoria e uma geral, com o total geral. Aqui: os itens das notas
// recebidas (concluídas no Omie), o quadro categoria × mês da emissão com os
// totais, e o que vai para o Excel, o CSV e o PDF.
//
// O que entra: o item da nota concluída, fora o item que o recebimento ignora
// (`cIgnorarItem`). A nota ainda a conferir fica de fora (não é compra
// registrada), e a tela conta quantas são. A categoria é a do item; sem ela, a
// da compra (`cCategCompra`); sem as duas, "Sem categoria". O nome vem do
// cadastro de categorias da empresa trazido do Omie, pelo código.
//
// Puro.

import { formatarCompetencia, formatarReaisDeCentavos } from "@/lib/format";
import type { Recebimento } from "@/lib/integracoes/omie/recebimentos";
import type { AbaDaTabela, ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { BlocoDoPdf } from "@/lib/dp2/tabelaPdf";
import { diaPorExtenso } from "./prontosDoBpo";

/** O código do "sem categoria" no filtro (o vazio do painel é "todas"). */
export const SEM_CATEGORIA = "sem";
const ROTULO_SEM_CATEGORIA = "Sem categoria";

export type ItemDeCompra = {
  chave: string;
  notaId: string;
  emissao: string;
  /** "AAAA-MM" da emissão. */
  mes: string;
  nota: string;
  fornecedor: string;
  codigo: string;
  produto: string;
  /** O código da categoria, ou `null` (sem categoria). */
  categoriaCodigo: string | null;
  categoria: string;
  quantidade: number | null;
  unidade: string | null;
  precoUnitario: number | null;
  centavos: number;
};

const nomeDaNota = (r: Pick<Recebimento, "numero" | "serie">) => `${r.numero}${r.serie ? `/${r.serie}` : ""}`;

/** O nome da categoria: o do cadastro, ou o código; sem código, "Sem categoria". */
export const nomeDaCategoria = (codigo: string | null, nomes: ReadonlyMap<string, string>) => (codigo ? (nomes.get(codigo) ?? codigo) : ROTULO_SEM_CATEGORIA);

/**
 * Os itens de compra das notas: só as concluídas, sem os itens ignorados e
 * sem a nota sem emissão (não cai em mês nenhum). O valor é o total do item;
 * sem ele, a quantidade vezes o preço.
 */
export function itensDeCompra(notas: readonly Recebimento[], nomes: ReadonlyMap<string, string>): ItemDeCompra[] {
  const saida: ItemDeCompra[] = [];
  for (const n of notas) {
    if (n.situacao !== "concluido" || !n.emissao) continue;
    for (const i of n.itens) {
      if (i.ignorado) continue;
      const valor = i.valor ?? (i.quantidade !== null && i.precoUnitario !== null ? i.quantidade * i.precoUnitario : 0);
      const categoriaCodigo = i.categoria ?? n.categoria;
      saida.push({
        chave: `${n.id}:${i.id}`,
        notaId: n.id,
        emissao: n.emissao,
        mes: n.emissao.slice(0, 7),
        nota: nomeDaNota(n),
        fornecedor: n.fornecedor,
        codigo: i.codigo,
        produto: i.descricao,
        categoriaCodigo,
        categoria: nomeDaCategoria(categoriaCodigo, nomes),
        quantidade: i.quantidade,
        unidade: i.unidade,
        precoUnitario: i.precoUnitario,
        centavos: Math.round(valor * 100),
      });
    }
  }
  return saida;
}

// ─── Os filtros ──────────────────────────────────────────────────────────────

export type FiltrosDasCompras = {
  /** Os meses da emissão, "AAAA-MM". */
  de: string;
  ate: string;
  /** O código da categoria, `SEM_CATEGORIA` ou `null` (todas). */
  categoria: string | null;
};

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesDoEndereco = (v: string | undefined) => (v && MES.test(v) ? v : null);

/** Código de categoria do Omie vindo do endereço (2.04.01): até 20 letras, dígitos, "_", "." ou "-". Conferido letra a letra, sem regex sobre o texto de fora. */
function codigoDeCategoriaValido(v: string): boolean {
  if (v.length < 1 || v.length > 20) return false;
  for (const c of v) {
    const ok = (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_" || c === "." || c === "-";
    if (!ok) return false;
  }
  return true;
}

/**
 * Os filtros do endereço. Sem período, o ano até o mês de hoje: o relatório do
 * BPO é de anos, e o ano corrente é o recorte que ele mais olha.
 */
export function lerFiltrosDasCompras(p: Record<string, string | undefined>, hojeKey: string): FiltrosDasCompras {
  const padraoDe = `${hojeKey.slice(0, 4)}-01`;
  const padraoAte = hojeKey.slice(0, 7);
  const de = mesDoEndereco(p.de) ?? (mesDoEndereco(p.ate) ? mesDoEndereco(p.ate)! : padraoDe);
  const ate = mesDoEndereco(p.ate) ?? (mesDoEndereco(p.de) ? de : padraoAte);
  const categoria = p.categoria && codigoDeCategoriaValido(p.categoria) ? p.categoria : null;
  return { de: de <= ate ? de : ate, ate: de <= ate ? ate : de, categoria };
}

export function paramsDasCompras(f: FiltrosDasCompras, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.categoria) q.set("categoria", f.categoria);
  q.set("de", f.de);
  q.set("ate", f.ate);
  return q;
}

/** O primeiro e o último dia do período ("AAAA-MM-DD"), para a consulta. */
export function diasDoPeriodo(f: Pick<FiltrosDasCompras, "de" | "ate">): { deKey: string; ateKey: string } {
  const [a, m] = f.ate.split("-").map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { deKey: `${f.de}-01`, ateKey: `${f.ate}-${String(ultimo).padStart(2, "0")}` };
}

export function filtrarCompras(itens: readonly ItemDeCompra[], f: FiltrosDasCompras): ItemDeCompra[] {
  return itens.filter((i) => {
    if (i.mes < f.de || i.mes > f.ate) return false;
    if (f.categoria === SEM_CATEGORIA) return i.categoriaCodigo === null;
    if (f.categoria) return i.categoriaCodigo === f.categoria;
    return true;
  });
}

/** A ordem do modelo: emissão, nota, fornecedor e a ordem do item. */
export function ordenarCompras(itens: readonly ItemDeCompra[]): ItemDeCompra[] {
  return [...itens].sort(
    (a, b) =>
      a.emissao.localeCompare(b.emissao) ||
      a.fornecedor.localeCompare(b.fornecedor, "pt-BR") ||
      a.nota.localeCompare(b.nota, "pt-BR", { numeric: true }) ||
      a.chave.localeCompare(b.chave, "pt-BR", { numeric: true })
  );
}

// ─── O resumo ────────────────────────────────────────────────────────────────

export type LinhaDaCategoria = { codigo: string | null; categoria: string; itens: number; valores: number[]; centavos: number };

export type ResumoDasCompras = {
  total: { centavos: number; itens: number; notas: number; fornecedores: number };
  /** Os meses da emissão que têm compra, em ordem. */
  meses: string[];
  /** Uma linha por categoria, da que mais comprou para a que menos. */
  porCategoria: LinhaDaCategoria[];
  totalPorMes: number[];
};

/** O quadro categoria × mês da emissão, com o total de cada categoria e de cada mês. */
export function resumirCompras(itens: readonly ItemDeCompra[]): ResumoDasCompras {
  const meses = [...new Set(itens.map((i) => i.mes))].sort();
  const indice = new Map(meses.map((m, i) => [m, i]));
  const categorias = new Map<string, LinhaDaCategoria>();
  const totalPorMes = meses.map(() => 0);
  const notas = new Set<string>();
  const fornecedores = new Set<string>();
  let centavos = 0;
  for (const i of itens) {
    const k = i.categoriaCodigo ?? "";
    const c = categorias.get(k) ?? { codigo: i.categoriaCodigo, categoria: i.categoria, itens: 0, valores: meses.map(() => 0), centavos: 0 };
    const m = indice.get(i.mes)!;
    c.itens += 1;
    c.valores[m]! += i.centavos;
    c.centavos += i.centavos;
    categorias.set(k, c);
    totalPorMes[m]! += i.centavos;
    centavos += i.centavos;
    notas.add(i.notaId);
    fornecedores.add(i.fornecedor);
  }
  return {
    total: { centavos, itens: itens.length, notas: notas.size, fornecedores: fornecedores.size },
    meses,
    porCategoria: [...categorias.values()].sort((a, b) => b.centavos - a.centavos || a.categoria.localeCompare(b.categoria, "pt-BR")),
    totalPorMes,
  };
}

/** As categorias que têm compra no período (para as opções do Filtros), com quantos itens. */
export function categoriasDasCompras(itens: readonly ItemDeCompra[]): { codigo: string | null; categoria: string; n: number }[] {
  const m = new Map<string, { codigo: string | null; categoria: string; n: number }>();
  for (const i of itens) {
    const k = i.categoriaCodigo ?? "";
    const c = m.get(k) ?? { codigo: i.categoriaCodigo, categoria: i.categoria, n: 0 };
    c.n += 1;
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => (a.codigo === null ? 1 : b.codigo === null ? -1 : a.categoria.localeCompare(b.categoria, "pt-BR")));
}

export const rotuloDoMes = (m: string) => formatarCompetencia(m);

// ─── Excel, CSV e PDF ────────────────────────────────────────────────────────

const COLUNAS_DOS_ITENS: ColunaDaTabela[] = [
  { nome: "Data de emissão", tipo: "data" },
  { nome: "Nota fiscal", tipo: "texto", largura: 12 },
  { nome: "Fornecedor", tipo: "texto", largura: 36 },
  { nome: "Código do produto", tipo: "texto", largura: 14 },
  { nome: "Descrição do produto", tipo: "texto", largura: 40 },
  { nome: "Categoria", tipo: "texto", largura: 32 },
  { nome: "Quantidade", tipo: "decimal" },
  { nome: "Unidade", tipo: "texto", largura: 8 },
  { nome: "Valor unitário", tipo: "decimal", largura: 14 },
  { nome: "Total do item", tipo: "reais", largura: 16 },
];

const linhaDoItem = (i: ItemDeCompra) => [i.emissao, i.nota, i.fornecedor, i.codigo, i.produto, i.categoria, i.quantidade, i.unidade, i.precoUnitario, i.centavos];

export function abaDosItens(itens: readonly ItemDeCompra[]): AbaDaTabela {
  return { aba: "Itens", tabela: "ComprasPorItem", colunas: COLUNAS_DOS_ITENS, linhas: itens.map(linhaDoItem), semLinhas: "Nenhuma compra neste recorte." };
}

export function abaDoQuadroDasCompras(r: ResumoDasCompras): AbaDaTabela {
  return {
    aba: "Por categoria e mês",
    tabela: "ComprasPorCategoriaEMes",
    colunas: [
      { nome: "Categoria", tipo: "texto", largura: 32 },
      { nome: "Itens", tipo: "inteiro" },
      ...r.meses.map((m): ColunaDaTabela => ({ nome: rotuloDoMes(m), tipo: "reais" })),
      { nome: "Total", tipo: "reais", largura: 16 },
    ],
    linhas: r.porCategoria.map((c) => [c.categoria, c.itens, ...c.valores, c.centavos]),
    semLinhas: "Nenhuma compra neste recorte.",
  };
}

/** Até quantas categorias ganham aba própria no Excel (como o modelo); acima disso, só a geral e o quadro. */
export const MAXIMO_DE_ABAS_POR_CATEGORIA = 20;

/** O nome da aba do Excel: sem os caracteres que ele recusa, até 31, sem repetir. */
export function nomeDaAba(texto: string, usados: Set<string>): string {
  const limpo = texto.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim() || ROTULO_SEM_CATEGORIA;
  let nome = limpo.slice(0, 31);
  for (let n = 2; usados.has(nome.toLowerCase()) || ["itens", "por categoria e mês", "filtros"].includes(nome.toLowerCase()); n++) {
    const sufixo = ` (${n})`;
    nome = `${limpo.slice(0, 31 - sufixo.length)}${sufixo}`;
  }
  usados.add(nome.toLowerCase());
  return nome;
}

/** Uma aba por categoria, como o modelo (só quando são até `MAXIMO_DE_ABAS_POR_CATEGORIA`). */
export function abasPorCategoria(itens: readonly ItemDeCompra[], r: ResumoDasCompras): AbaDaTabela[] {
  if (r.porCategoria.length < 2 || r.porCategoria.length > MAXIMO_DE_ABAS_POR_CATEGORIA) return [];
  const usados = new Set<string>();
  return r.porCategoria.map((c, n) => ({
    aba: nomeDaAba(c.categoria, usados),
    tabela: `Categoria_${n + 1}`,
    colunas: COLUNAS_DOS_ITENS,
    linhas: itens.filter((i) => i.categoriaCodigo === c.codigo).map(linhaDoItem),
  }));
}

/** O CSV: os itens (a mesma aba "Itens"). */
export function tabelaDasCompras(itens: readonly ItemDeCompra[]) {
  const aba = abaDosItens(itens);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

const reais = (centavos: number) => formatarReaisDeCentavos(centavos).replace(/ /g, " ");
const NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const quantidade = (i: ItemDeCompra) => (i.quantidade === null ? "" : `${NUMERO.format(i.quantidade)}${i.unidade ? ` ${i.unidade}` : ""}`);
const unitario = (n: number | null) => (n === null ? "" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(n));

/** O PDF: o quadro por categoria e mês e os itens, com o total geral. */
export function blocosDasCompras(itens: readonly ItemDeCompra[], r: ResumoDasCompras, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Compras por categoria" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Total das compras", reais(r.total.centavos)],
        ["Notas", String(r.total.notas)],
        ["Itens", String(r.total.itens)],
        ["Fornecedores", String(r.total.fornecedores)],
      ],
    },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Por categoria e mês da emissão" },
    {
      tipo: "tabela",
      colunas: [{ titulo: "Categoria", peso: 4 }, ...r.meses.map((m) => ({ titulo: rotuloDoMes(m), peso: 2, direita: true })), { titulo: "Total", peso: 2.2, direita: true }],
      linhas: [
        ...r.porCategoria.map((c) => ({ celulas: [c.categoria, ...c.valores.map(reais), reais(c.centavos)] })),
        { celulas: ["Total geral", ...r.totalPorMes.map(reais), reais(r.total.centavos)], negrito: true },
      ],
    },
    { tipo: "titulo", texto: "Itens" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Emissão", peso: 1.6 },
        { titulo: "Nota", peso: 1.4 },
        { titulo: "Fornecedor", peso: 4 },
        { titulo: "Produto", peso: 4.5 },
        { titulo: "Categoria", peso: 3 },
        { titulo: "Quantidade", peso: 1.8, direita: true },
        { titulo: "Unitário", peso: 1.8, direita: true },
        { titulo: "Total", peso: 2, direita: true },
      ],
      linhas: [
        ...itens.map((i) => ({ celulas: [diaPorExtenso(i.emissao), i.nota, i.fornecedor, i.produto, i.categoria, quantidade(i), unitario(i.precoUnitario), reais(i.centavos)] })),
        { celulas: ["Total geral", "", "", "", "", "", "", reais(r.total.centavos)], negrito: true },
      ],
    },
  ];
}
