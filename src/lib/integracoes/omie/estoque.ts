// A posição de estoque do Omie, só para consulta (03/12/2026, FUN-1001).
//
// Os nomes vêm da documentação pública (`estoque/consulta` › ListarPosEstoque,
// app.omie.com.br/api/v1/estoque/consulta/, lida em 03/12/2026) e ainda não
// foram vistos numa resposta real — a leitura é defensiva: número que falta
// vira nulo e aparece como "—", e o produto sem código nem descrição sai.
//
// Só leitura, lida na hora e não gravada: o Connect não guarda o estoque do
// cliente nem escreve no Omie (decisão do Kauan, 03/12/2026).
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
  };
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

/** "AAAA-MM-DD" → "DD/MM/AAAA", o formato de data do Omie. */
export function dataParaOOmie(key: string): string {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

/**
 * Os itens cujo código ou descrição têm todas as palavras da busca, sem
 * acento nem caixa. Busca vazia devolve tudo.
 */
export function filtrarEstoque(itens: readonly ItemDoEstoque[], busca: string): ItemDoEstoque[] {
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
