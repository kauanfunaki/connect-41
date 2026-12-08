// A posição de estoque do Omie, só para consulta (03/12/2026, FUN-1001).
//
// Os nomes vêm da documentação pública (`estoque/consulta` › ListarPosEstoque,
// app.omie.com.br/api/v1/estoque/consulta/, lida em 03/12/2026) e ainda não
// foram vistos numa resposta real — a leitura é defensiva: número que falta
// vira nulo e aparece como "—", e o produto sem código nem descrição sai.
//
// Só leitura: o Connect não escreve no Omie (decisão do Kauan, 03/12/2026, e
// K1/K5). Desde 06/12/2026 (MEL-1145, alternativa A do ponto 14 dos Ajustes
// Connect) a última leitura fica guardada no banco, por produto e local — o
// espelho (`estoqueServidor.ts`) —, e a tela lê de lá. Os locais vêm do
// `estoque/local` › ListarLocaisEstoque e o cadastro resumido do
// `geral/produtos` › ListarProdutos, lidos na documentação pública em
// 06/12/2026, também ainda não vistos numa resposta real.
//
// O `ListarPosEstoque` não filtra por código nem por descrição (só pela lista
// de ids de produto): a busca da tela é feita aqui, sobre a posição inteira.
//
// Puro.

import { dataDoExtrato } from "./extrato";

/**
 * O módulo da tela (`/estoque-do-omie`), no BPO, desligado por padrão. Não é
 * o Estoque do Financeiro (`/estoque`, o patrimônio do próprio escritório).
 */
export const MODULO_ESTOQUE_OMIE = "bpo_estoque_omie";

/** Sem acento, sem caixa, espaço colapsado: para comparar na busca. */
function chaveDeTexto(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type ItemDoEstoque = {
  /** `nCodProd`: o id do produto no Omie. */
  id: string;
  /** `cCodigo`: o código que aparece na tela do Omie. */
  codigo: string;
  descricao: string;
  saldo: number | null;
  reservado: number | null;
  fisico: number | null;
  /** O custo médio contábil (`nCMC`), em reais. */
  cmc: number | null;
  estoqueMinimo: number | null;
  /** Quanto está em pedido de venda aberto (`nPendente`). */
  pendente: number | null;
  /** `codigo_local_estoque`: o local da linha, quando o Omie manda. */
  local: string | null;
};

export type PaginaDoEstoque = {
  itens: ItemDoEstoque[];
  totalDePaginas: number;
  totalDeRegistros: number | null;
  /** A data da posição que o Omie devolveu, "AAAA-MM-DD". */
  dataDaPosicao: string | null;
};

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

/** Um item de `produtos`. */
export function lerItemDoEstoque(item: unknown): ItemDoEstoque | null {
  const p = obj(item);
  const id = texto(p.nCodProd);
  const codigo = texto(p.cCodigo) || texto(p.cCodInt);
  const descricao = texto(p.cDescricao);
  if (!codigo && !descricao) return null;
  return {
    id: id || codigo,
    codigo: codigo.slice(0, 60),
    descricao: descricao.slice(0, 120),
    saldo: numero(p.nSaldo),
    reservado: numero(p.reservado),
    fisico: numero(p.fisico),
    cmc: numero(p.nCMC),
    estoqueMinimo: numero(p.estoque_minimo),
    pendente: numero(p.nPendente),
    local: idDoOmie(p.codigo_local_estoque),
  };
}

/** Id numérico do Omie como texto ("0" e vazio contam como sem id). */
function idDoOmie(v: unknown): string | null {
  const t = texto(v);
  return t && t !== "0" ? t.slice(0, 30) : null;
}

/** "S"/"N", true/false: o jeito do Omie de dizer sim. */
function sim(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  return texto(v).toUpperCase() === "S";
}

export type LocalDoEstoque = {
  /** `codigo_local_estoque`: o id do local no Omie. */
  id: string;
  /** `codigo`: o código que aparece na tela do Omie. */
  codigo: string | null;
  descricao: string;
  /** `tipo`, como o Omie escreve. */
  tipo: string | null;
  padrao: boolean;
  inativo: boolean;
};

/** Um item de `locaisEncontrados` (ListarLocaisEstoque). Sem id, sai. */
export function lerLocalDoEstoque(item: unknown): LocalDoEstoque | null {
  const l = obj(item);
  const id = idDoOmie(l.codigo_local_estoque);
  if (!id) return null;
  const codigo = texto(l.codigo).slice(0, 30) || null;
  return {
    id,
    codigo,
    descricao: (texto(l.descricao) || codigo || `Local ${id}`).slice(0, 120),
    tipo: texto(l.tipo).slice(0, 40) || null,
    padrao: sim(l.padrao),
    inativo: sim(l.inativo),
  };
}

/** Uma página do `ListarLocaisEstoque`. */
export function lerPaginaDeLocais(corpo: unknown): { locais: LocalDoEstoque[]; totalDePaginas: number } {
  const o = obj(corpo);
  const locais: LocalDoEstoque[] = [];
  for (const i of lista(o.locaisEncontrados)) {
    const lido = lerLocalDoEstoque(i);
    if (lido) locais.push(lido);
  }
  const paginas = Number(o.nTotPaginas ?? 1);
  return { locais, totalDePaginas: Number.isFinite(paginas) && paginas > 0 ? paginas : 1 };
}

export type ProdutoDoCadastro = {
  /** `codigo_produto`: o mesmo id do `nCodProd` da posição. */
  id: string;
  codigo: string;
  descricao: string;
  unidade: string | null;
  familia: string | null;
  ncm: string | null;
  inativo: boolean;
};

/** Um item de `produto_servico_cadastro` (ListarProdutos). Sem id, sai. */
export function lerProdutoDoCadastro(item: unknown): ProdutoDoCadastro | null {
  const p = obj(item);
  const id = idDoOmie(p.codigo_produto);
  if (!id) return null;
  return {
    id,
    codigo: texto(p.codigo).slice(0, 60),
    descricao: texto(p.descricao).slice(0, 120),
    unidade: texto(p.unidade).slice(0, 10) || null,
    familia: texto(p.descricao_familia).slice(0, 80) || null,
    ncm: texto(p.ncm).slice(0, 12) || null,
    inativo: sim(p.inativo),
  };
}

/** Uma página do `ListarProdutos`. */
export function lerPaginaDeProdutos(corpo: unknown): { produtos: ProdutoDoCadastro[]; totalDePaginas: number } {
  const o = obj(corpo);
  const produtos: ProdutoDoCadastro[] = [];
  for (const i of lista(o.produto_servico_cadastro)) {
    const lido = lerProdutoDoCadastro(i);
    if (lido) produtos.push(lido);
  }
  const paginas = Number(o.total_de_paginas ?? 1);
  return { produtos, totalDePaginas: Number.isFinite(paginas) && paginas > 0 ? paginas : 1 };
}

/** Uma página do `ListarPosEstoque`. */
export function lerPaginaDoEstoque(corpo: unknown): PaginaDoEstoque {
  const o = obj(corpo);
  const itens: ItemDoEstoque[] = [];
  for (const i of lista(o.produtos)) {
    const lido = lerItemDoEstoque(i);
    if (lido) itens.push(lido);
  }
  const paginas = Number(o.nTotPaginas ?? 1);
  const registros = Number(o.nTotRegistros);
  return {
    itens,
    totalDePaginas: Number.isFinite(paginas) && paginas > 0 ? paginas : 1,
    totalDeRegistros: o.nTotRegistros !== undefined && Number.isFinite(registros) ? registros : null,
    dataDaPosicao: dataDoExtrato(o.dDataPosicao),
  };
}

/** Uma linha do espelho no banco: um produto num local, com a família e a unidade do cadastro. */
export type LinhaDoEspelho = Omit<ItemDoEstoque, "local"> & { local: string; unidade: string | null; familia: string | null };

/** Um produto somado em todos os locais (ou no local escolhido), com o saldo de cada local. */
export type ProdutoNaPosicao = Omit<LinhaDoEspelho, "local"> & { porLocal: { local: string; saldo: number | null }[] };

const somar = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : a + b);

/**
 * Junta as linhas do mesmo produto: as quantidades somam (o mínimo do Omie é
 * por local, então também soma) e o CMC é a média pelos saldos positivos — sem
 * saldo positivo, o primeiro CMC que houver. Em ordem de descrição.
 */
export function juntarPorProduto(linhas: readonly LinhaDoEspelho[]): ProdutoNaPosicao[] {
  type Acumulado = ProdutoNaPosicao & { pesoDoCmc: number; somaDoCmc: number };
  const porId = new Map<string, Acumulado>();
  for (const l of linhas) {
    let a = porId.get(l.id);
    if (!a) {
      a = {
        id: l.id,
        codigo: l.codigo,
        descricao: l.descricao,
        unidade: l.unidade,
        familia: l.familia,
        saldo: null,
        reservado: null,
        fisico: null,
        estoqueMinimo: null,
        pendente: null,
        cmc: null,
        porLocal: [],
        pesoDoCmc: 0,
        somaDoCmc: 0,
      };
      porId.set(l.id, a);
    }
    a.saldo = somar(a.saldo, l.saldo);
    a.reservado = somar(a.reservado, l.reservado);
    a.fisico = somar(a.fisico, l.fisico);
    a.estoqueMinimo = somar(a.estoqueMinimo, l.estoqueMinimo);
    a.pendente = somar(a.pendente, l.pendente);
    if (l.cmc !== null) {
      if (l.saldo !== null && l.saldo > 0) {
        a.pesoDoCmc += l.saldo;
        a.somaDoCmc += l.saldo * l.cmc;
      } else if (a.cmc === null && a.pesoDoCmc === 0) {
        a.cmc = l.cmc;
      }
    }
    a.porLocal.push({ local: l.local, saldo: l.saldo });
  }
  return [...porId.values()]
    .map(({ pesoDoCmc, somaDoCmc, ...p }) => ({ ...p, cmc: pesoDoCmc > 0 ? somaDoCmc / pesoDoCmc : p.cmc }))
    .sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR") || a.codigo.localeCompare(b.codigo, "pt-BR"));
}

/** "AAAA-MM-DD" → "DD/MM/AAAA", o formato de data do Omie. */
export function dataParaOOmie(key: string): string {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

/**
 * Os itens cujo código ou descrição têm todas as palavras da busca, sem
 * acento nem caixa. Busca vazia devolve tudo.
 */
export function filtrarEstoque<T extends Pick<ItemDoEstoque, "codigo" | "descricao">>(itens: readonly T[], busca: string): T[] {
  const palavras = chaveDeTexto(busca).split(" ").filter(Boolean);
  if (palavras.length === 0) return [...itens];
  return itens.filter((i) => {
    const alvo = chaveDeTexto(`${i.codigo} ${i.descricao}`);
    return palavras.every((p) => alvo.includes(p));
  });
}

/** Abaixo do mínimo: só quando o Omie diz o mínimo (maior que zero) e o saldo. */
export function abaixoDoMinimo(i: Pick<ItemDoEstoque, "saldo" | "estoqueMinimo">): boolean {
  return i.saldo !== null && i.estoqueMinimo !== null && i.estoqueMinimo > 0 && i.saldo < i.estoqueMinimo;
}

/** A página pedida (de 1), presa entre a primeira e a última. */
export function paginar<T>(itens: readonly T[], pagina: number, porPagina: number): { itens: T[]; pagina: number; totalDePaginas: number } {
  const totalDePaginas = Math.max(1, Math.ceil(itens.length / porPagina));
  const atual = Math.min(Math.max(1, Math.floor(Number.isFinite(pagina) ? pagina : 1)), totalDePaginas);
  return { itens: itens.slice((atual - 1) * porPagina, atual * porPagina), pagina: atual, totalDePaginas };
}

// ─── As telas no jeito do Omie (06/12/2026, MEL-1145, passo 3 do plano) ─────

// ─── O que pede atenção (08/12/2026, BUG-1200, escolha E1 = A do Kauan) ─────
//
// A Posição ganhou a coluna Situação e o resumo acima das abas, com os alertas
// que filtram. Tudo sai da última leitura guardada (saldo, mínimo e o que está
// em pedido de venda, o `nPendente` do Omie): nada de chamada nova.

/** Saldo abaixo de zero: o Omie deixou sair mais do que entrou. */
export function saldoNegativo(p: Pick<ItemDoEstoque, "saldo">): boolean {
  return p.saldo !== null && p.saldo < 0;
}

/**
 * A situação do produto na coluna Situação, a mais grave primeiro: o saldo
 * negativo também está abaixo do mínimo, mas conta só como negativo, para os
 * números de cima não contarem o mesmo produto duas vezes.
 */
export type SituacaoDoProduto = "negativo" | "abaixo-do-minimo" | "ok";

export function situacaoDoProduto(p: Pick<ItemDoEstoque, "saldo" | "estoqueMinimo">): SituacaoDoProduto {
  if (saldoNegativo(p)) return "negativo";
  if (abaixoDoMinimo(p)) return "abaixo-do-minimo";
  return "ok";
}

/**
 * O pedido de venda aberto pede mais do que o saldo: quando faturar, falta
 * produto. Só com os dois números (o `nPendente` e o saldo) e pedido de verdade.
 */
export function pedidoMaiorQueOSaldo(p: Pick<ItemDoEstoque, "saldo" | "pendente">): boolean {
  return p.pendente !== null && p.pendente > 0 && p.saldo !== null && p.pendente > p.saldo;
}

/** O produto não pede nada: nem situação, nem pedido maior que o saldo. */
export function produtoEmDia(p: Pick<ItemDoEstoque, "saldo" | "estoqueMinimo" | "pendente">): boolean {
  return situacaoDoProduto(p) === "ok" && !pedidoMaiorQueOSaldo(p);
}

/** Sem saldo: zero, ou o Omie não disse (o negativo é outra coisa). */
export function saldoZerado(p: Pick<ItemDoEstoque, "saldo">): boolean {
  return p.saldo === null || p.saldo === 0;
}

/** Os campos do painel de Filtros da Posição (08/12/2026): situação e saldo. */
export type FiltroDeSituacao = "" | "abaixo-do-minimo" | "negativo" | "pedido-maior" | "ok";
export type FiltroDeSaldo = "" | "com-saldo" | "zerado";
export type RecorteDaPosicao = { situacao: FiltroDeSituacao; saldo: FiltroDeSaldo };

const SITUACOES: readonly FiltroDeSituacao[] = ["abaixo-do-minimo", "negativo", "pedido-maior", "ok"];
const SALDOS: readonly FiltroDeSaldo[] = ["com-saldo", "zerado"];

/**
 * O recorte da URL. O `?recorte=` de antes de 08/12/2026 ("com-saldo",
 * "abaixo-do-minimo") ainda vale, para o endereço guardado não cair na lista
 * inteira.
 */
export function lerRecorte(p: { situacao?: string; saldo?: string; recorte?: string }): RecorteDaPosicao {
  const situacao = SITUACOES.find((s) => s === p.situacao) ?? (p.recorte === "abaixo-do-minimo" ? "abaixo-do-minimo" : "");
  const saldo = SALDOS.find((s) => s === p.saldo) ?? (p.recorte === "com-saldo" ? "com-saldo" : "");
  return { situacao, saldo };
}

/** As linhas de um local só, ou todas (`null`). */
export function linhasDoLocal(linhas: readonly LinhaDoEspelho[], local: string | null): LinhaDoEspelho[] {
  return local ? linhas.filter((l) => l.local === local) : [...linhas];
}

type ParaRecortar = Pick<ItemDoEstoque, "saldo" | "estoqueMinimo" | "pendente">;

function casaComASituacao(p: ParaRecortar, situacao: FiltroDeSituacao): boolean {
  if (situacao === "pedido-maior") return pedidoMaiorQueOSaldo(p);
  if (situacao === "ok") return produtoEmDia(p);
  if (situacao) return situacaoDoProduto(p) === situacao;
  return true;
}

function casaComOSaldo(p: ParaRecortar, saldo: FiltroDeSaldo): boolean {
  if (saldo === "com-saldo") return p.saldo !== null && p.saldo > 0;
  if (saldo === "zerado") return saldoZerado(p);
  return true;
}

export function recortarPosicao<T extends ParaRecortar>(produtos: readonly T[], recorte: RecorteDaPosicao): T[] {
  return produtos.filter((p) => casaComASituacao(p, recorte.situacao) && casaComOSaldo(p, recorte.saldo));
}

/** Quantos produtos cada opção do painel de Filtros mostraria (o `n` da opção). */
export function contagemDosRecortes(produtos: readonly ParaRecortar[]): Record<Exclude<FiltroDeSituacao, "">, number> & Record<Exclude<FiltroDeSaldo, "">, number> {
  const n = { "abaixo-do-minimo": 0, negativo: 0, "pedido-maior": 0, ok: 0, "com-saldo": 0, zerado: 0 };
  for (const p of produtos) {
    for (const s of SITUACOES) if (s && casaComASituacao(p, s)) n[s as Exclude<FiltroDeSituacao, "">]++;
    for (const s of SALDOS) if (s && casaComOSaldo(p, s)) n[s as Exclude<FiltroDeSaldo, "">]++;
  }
  return n;
}

/** Saldo × CMC, em reais, só com saldo positivo e CMC conhecido. */
export function valorEmEstoque(p: Pick<ItemDoEstoque, "saldo" | "cmc">): number | null {
  return p.saldo !== null && p.saldo > 0 && p.cmc !== null ? p.saldo * p.cmc : null;
}

/**
 * O resumo acima das abas (08/12/2026, E1 = A), da empresa inteira — todos os
 * locais —, e por isso igual nas três abas: o valor, quantos têm saldo (de
 * quantos, e os zerados) e os alertas.
 */
export type ResumoDoEstoque = {
  produtos: number;
  comSaldo: number;
  zerados: number;
  negativos: number;
  abaixoDoMinimo: number;
  pedidoMaior: number;
  valor: number;
};

export function resumoDoEstoque(produtos: readonly Pick<ItemDoEstoque, "saldo" | "cmc" | "estoqueMinimo" | "pendente">[]): ResumoDoEstoque {
  const r: ResumoDoEstoque = { produtos: produtos.length, comSaldo: 0, zerados: 0, negativos: 0, abaixoDoMinimo: 0, pedidoMaior: 0, valor: 0 };
  for (const p of produtos) {
    if (p.saldo !== null && p.saldo > 0) r.comSaldo++;
    if (saldoZerado(p)) r.zerados++;
    const situacao = situacaoDoProduto(p);
    if (situacao === "negativo") r.negativos++;
    if (situacao === "abaixo-do-minimo") r.abaixoDoMinimo++;
    if (pedidoMaiorQueOSaldo(p)) r.pedidoMaior++;
    r.valor += valorEmEstoque(p) ?? 0;
  }
  return r;
}

/**
 * Os produtos que pedem atenção, o mais grave primeiro (negativo, abaixo do
 * mínimo, pedido maior que o saldo) e, dentro de cada um, na ordem da
 * Posição: os atalhos da aba Movimentos.
 */
export function produtosQuePedemAtencao<T extends ParaRecortar>(produtos: readonly T[], limite: number): T[] {
  const peso = (p: T) => {
    const s = situacaoDoProduto(p);
    if (s === "negativo") return 0;
    if (s === "abaixo-do-minimo") return 1;
    return pedidoMaiorQueOSaldo(p) ? 2 : 3;
  };
  return produtos
    .map((p, i) => ({ p, i, peso: peso(p) }))
    .filter((x) => x.peso < 3)
    .sort((a, b) => a.peso - b.peso || a.i - b.i)
    .slice(0, Math.max(0, limite))
    .map((x) => x.p);
}

/** A parte de um todo, em por cento inteiro de 0 a 100 (a barra da aba Locais). */
export function parteDoTotal(valor: number, total: number): number {
  if (!(total > 0) || !(valor > 0)) return 0;
  return Math.min(100, Math.round((valor / total) * 100));
}

/** Por local: quantos produtos com saldo e quanto vale o que está lá (aba Locais). */
export function resumoPorLocal(linhas: readonly LinhaDoEspelho[]): Map<string, { produtosComSaldo: number; valor: number }> {
  const porLocal = new Map<string, { produtosComSaldo: number; valor: number }>();
  for (const l of linhas) {
    const r = porLocal.get(l.local) ?? { produtosComSaldo: 0, valor: 0 };
    if (l.saldo !== null && l.saldo > 0) r.produtosComSaldo++;
    r.valor += valorEmEstoque(l) ?? 0;
    porLocal.set(l.local, r);
  }
  return porLocal;
}

/**
 * O período do extrato (aba Movimentos), escolhido numa lista como no filtro
 * de período das telas: dias para trás a partir de hoje, ou o mês. Datas
 * "AAAA-MM-DD", de São Paulo.
 */
export const PERIODOS_DO_EXTRATO = [
  { value: "30", label: "Últimos 30 dias" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "mes", label: "Este mês" },
  { value: "mes-anterior", label: "Mês passado" },
] as const;
export type PeriodoDoExtrato = (typeof PERIODOS_DO_EXTRATO)[number]["value"];

export function lerPeriodo(v: string | undefined): PeriodoDoExtrato {
  return PERIODOS_DO_EXTRATO.some((p) => p.value === v) ? (v as PeriodoDoExtrato) : "30";
}

function somarDias(key: string, dias: number): string {
  const d = new Date(`${key}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function datasDoPeriodo(periodo: PeriodoDoExtrato, hoje: string): { de: string; ate: string } {
  if (periodo === "mes") return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  if (periodo === "mes-anterior") {
    const fimDoAnterior = somarDias(`${hoje.slice(0, 7)}-01`, -1);
    return { de: `${fimDoAnterior.slice(0, 7)}-01`, ate: fimDoAnterior };
  }
  return { de: somarDias(hoje, -(Number(periodo) - 1)), ate: hoje };
}

/**
 * Um movimento do extrato (Kardex) de um produto, do `ListarMovimentoEstoque`
 * (`estoque/consulta`). Os nomes vêm da documentação pública, lida em
 * 06/12/2026, e ainda não foram vistos numa resposta real: o sentido
 * (entrada ou saída) sai do `tipo` quando ele começa com E ou S, senão do
 * sinal da quantidade.
 */
export type MovimentoDoEstoque = {
  id: string;
  /** "AAAA-MM-DD". */
  data: string | null;
  /** `desOrigem`: venda, compra, ajuste, devolução… como o Omie escreve. */
  origem: string;
  documento: string | null;
  /** Quantidade com sinal: entrada positiva, saída negativa. */
  quantidade: number | null;
  /** O saldo depois do movimento. */
  saldo: number | null;
  cmc: number | null;
  valor: number | null;
  local: string | null;
  cancelado: boolean;
};

export function lerMovimento(item: unknown, posicao: number): MovimentoDoEstoque {
  const m = obj(item);
  const tipo = texto(m.tipo).toUpperCase();
  const qtde = numero(m.qtde);
  const saida = tipo.startsWith("S") || (!tipo.startsWith("E") && qtde !== null && qtde < 0);
  const quantidade = qtde === null ? null : saida ? -Math.abs(qtde) : Math.abs(qtde);
  const documento = texto(m.numDoc) || texto(m.numPedido);
  return {
    id: texto(m.idMov) || `mov-${posicao}`,
    data: dataDoExtrato(m.dtMov),
    origem: (texto(m.desOrigem) || texto(m.operacao) || texto(m.codOrigem) || "Movimento").slice(0, 80),
    documento: documento ? documento.slice(0, 40) : null,
    quantidade,
    saldo: numero(m.saldo),
    cmc: numero(m.cmc),
    valor: numero(m.valor),
    local: idDoOmie(m.codigo_local_estoque),
    cancelado: sim(m.cancelamento),
  };
}

/** Uma página do `ListarMovimentoEstoque`. */
export function lerPaginaDeMovimentos(corpo: unknown, inicio = 0): { movimentos: MovimentoDoEstoque[]; totalDePaginas: number } {
  const o = obj(corpo);
  const movimentos = lista(o.movProdutoListar).map((m, i) => lerMovimento(m, inicio + i));
  const paginas = Number(o.nTotPaginas ?? 1);
  return { movimentos, totalDePaginas: Number.isFinite(paginas) && paginas > 0 ? paginas : 1 };
}
