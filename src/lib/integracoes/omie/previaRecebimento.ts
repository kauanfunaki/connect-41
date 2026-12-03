// Prévia do recebimento de NF-e do Omie (FUN-1019, 03/12/2026).
//
// O BPO vai conferir no Connect a NF-e de compra antes de ela virar conta a
// pagar, e a conferência vai gravar no Omie pelo `produtos/recebimentonfe`.
// Antes de escrever esse adaptador, a regra do projeto: ver resposta real.
// Quem chama o Omie é scripts/omie-previa-recebimento-nfe.ts (só leitura);
// aqui ficam as funções puras — ler a listagem, contar por etapa e situação,
// achar os pendentes, mascarar a forma do `ConsultarRecebimento` e dizer que
// campos a conferência terá de preencher.
//
// Nada daqui devolve dado de cliente: a forma sai mascarada (letra vira "x",
// dígito vira "9"); ficam abertos só paginação, códigos de etapa/situação e as
// bandeiras S/N. O id do recebimento (`nIdReceb`) circula só para o script
// pedir o `ConsultarRecebimento`, e não é impresso.
//
// ── De onde vieram os nomes ─────────────────────────────────────────────────
//
// Da documentação pública (app.omie.com.br/api/v1/produtos/recebimentonfe/,
// conferida em 03/12/2026), e não de resposta real — tudo é lido de forma
// defensiva:
//
//   ListarRecebimentos  → nPagina, nTotalPaginas, nRegistros, nTotalRegistros,
//                         recebimentos[] (a forma do ConsultarRecebimento).
//                         Sem cExibirDetalhes "S", vem sem itensRecebimento,
//                         parcelasLista, departamentos, categorias e infoCadastro.
//   ConsultarRecebimento → cabec, itensRecebimento[], infoAdicionais,
//                         transporte, totais, parcelas{parcelasLista[]},
//                         departamentos[], categorias[], infoCadastro,
//                         observacoes, cteCfopEntrada.
//   cabec.cEtapa        "40", "50", "60", "70" ou "80": a coluna do recebimento;
//                       o NOME de cada coluna é configurado na conta — a
//                       documentação não diz qual é "a conferir".
//   infoCadastro        bandeiras S/N: cRecebido ("S" = recebimento concluído),
//                       cCancelada, cDenegado, cDevolvido, cFaturado,
//                       cAutorizado, cBloqueado. Não há bandeira de "conferido".

import { mascarar } from "./estrutura";
import { preenchido } from "./medicaoDeUso";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
/** Lista, ou o objeto sozinho como lista de um: a documentação chama de "array" e às vezes vem objeto. */
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
/** Objeto, ou o primeiro objeto de uma lista. */
const umObjeto = (v: unknown): Obj => (Array.isArray(v) ? obj(v.find((x) => x && typeof x === "object")) : obj(v));
const ehSim = (v: unknown): boolean => texto(v).toUpperCase() === "S";

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// ─── Datas ──────────────────────────────────────────────────────────────────

/** "dd/mm/aaaa" do Omie → "aaaa-mm-dd", ou `null`. */
export function dataIso(v: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(v));
  if (!m || m[1] === "00" || m[2] === "00" || m[3] === "0000") return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Dias inteiros de "aaaa-mm-dd" até `agora` (pela data em UTC; diferença de fuso é de no máximo um dia). */
export function diasDesde(iso: string, agora: Date): number {
  const [a, m, d] = iso.split("-").map(Number);
  const hoje = Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate());
  return Math.max(0, Math.floor((hoje - Date.UTC(a!, m! - 1, d!)) / 86_400_000));
}

// ─── A listagem ─────────────────────────────────────────────────────────────

/**
 * A situação do recebimento pelas bandeiras do `infoCadastro`:
 * cancelado (cancelada ou denegada), devolvido, concluído (`cRecebido` "S") ou
 * pendente (nenhuma delas). `indefinida`: a resposta veio sem `infoCadastro`
 * (a listagem sem `cExibirDetalhes` "S").
 */
export type Situacao = "pendente" | "concluido" | "cancelado" | "devolvido" | "indefinida";

export const ROTULO_DA_SITUACAO: Record<Situacao, string> = {
  pendente: "pendente (não concluído)",
  concluido: "concluído (cRecebido S)",
  cancelado: "cancelado/denegado",
  devolvido: "devolvido",
  indefinida: "sem infoCadastro",
};

export function situacaoDoRecebimento(recebimento: unknown): Situacao {
  const info = umObjeto(obj(recebimento).infoCadastro);
  if (Object.keys(info).length === 0) return "indefinida";
  if (ehSim(info.cCancelada) || ehSim(info.cDenegado)) return "cancelado";
  if (ehSim(info.cDevolvido)) return "devolvido";
  if (ehSim(info.cRecebido)) return "concluido";
  return "pendente";
}

export const SEM_ETAPA = "(sem etapa)";

/** Um recebimento da listagem, no mínimo que a contagem usa. */
export type RecebimentoDaLista = {
  /** `cabec.nIdReceb` — só para o `ConsultarRecebimento`; não é impresso. */
  id: string;
  etapa: string;
  /** `cabec.cModeloNFe`: "55" NF-e, "57"/"67" CT-e. */
  modelo: string;
  /** `cabec.dEmissaoNFe` em "aaaa-mm-dd". */
  emissao: string | null;
  situacao: Situacao;
};

export function lerRecebimento(bruto: unknown): RecebimentoDaLista {
  const cabec = umObjeto(obj(bruto).cabec);
  return {
    id: texto(cabec.nIdReceb),
    etapa: texto(cabec.cEtapa).slice(0, 4) || SEM_ETAPA,
    modelo: texto(cabec.cModeloNFe).slice(0, 4) || "(sem modelo)",
    emissao: dataIso(cabec.dEmissaoNFe),
    situacao: situacaoDoRecebimento(bruto),
  };
}

/** Uma página de `ListarRecebimentos`. `total` nulo quando a resposta não traz `nTotalRegistros`. */
export function paginaDeRecebimentos(corpo: unknown): { recebimentos: RecebimentoDaLista[]; total: number | null; totalDePaginas: number } {
  const o = obj(corpo);
  const total = numero(o.nTotalRegistros);
  const paginas = numero(o.nTotalPaginas);
  return {
    recebimentos: lista(o.recebimentos).map(lerRecebimento),
    total: total !== null && total >= 0 ? Math.floor(total) : null,
    totalDePaginas: paginas && paginas > 0 ? Math.floor(paginas) : 1,
  };
}

/** Contagem por chave, em ordem de chave. */
export function contar(chaves: string[]): Record<string, number> {
  const cont = new Map<string, number>();
  for (const c of chaves) cont.set(c, (cont.get(c) ?? 0) + 1);
  return Object.fromEntries([...cont.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/** Os recebimentos agrupados por etapa. */
export function porEtapa(recebimentos: RecebimentoDaLista[]): Map<string, RecebimentoDaLista[]> {
  const m = new Map<string, RecebimentoDaLista[]>();
  for (const r of recebimentos) m.set(r.etapa, [...(m.get(r.etapa) ?? []), r]);
  return m;
}

/** A listagem já trouxe as bandeiras (`infoCadastro`) em todos? Aí não precisa da amostra por etapa. */
export function trazSituacao(recebimentos: RecebimentoDaLista[]): boolean {
  return recebimentos.length > 0 && recebimentos.every((r) => r.situacao !== "indefinida");
}

/** A data mais antiga ("aaaa-mm-dd") entre as dos recebimentos. */
function maisAntiga(recebimentos: RecebimentoDaLista[]): string | null {
  const datas = recebimentos.map((r) => r.emissao).filter((d): d is string => d !== null).sort();
  return datas[0] ?? null;
}

export type ResumoDaEtapa = {
  etapa: string;
  /** Quantos a listagem leu nesta etapa. */
  total: number;
  /** A emissão mais antiga desta etapa ("aaaa-mm-dd"). */
  maisAntiga: string | null;
  /** Quantos desta etapa vieram com as bandeiras (a amostra com `cExibirDetalhes` "S"). */
  amostra: number;
  porSituacao: Partial<Record<Situacao, number>>;
  /** A situação de todos da amostra, `misto` quando há mais de uma, `sem amostra` quando não deu para ler. */
  leitura: Situacao | "misto" | "sem amostra";
};

/**
 * Por etapa: quantos, a emissão mais antiga e, pela amostra com as bandeiras,
 * em que situação estão. É o que diz, nesta conta, qual coluna é a dos
 * pendentes — o nome das colunas é configuração do cliente.
 */
export function resumirEtapas(leves: RecebimentoDaLista[], amostras: Map<string, RecebimentoDaLista[]>): ResumoDaEtapa[] {
  return [...porEtapa(leves).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([etapa, doEtapa]) => {
      const amostra = (amostras.get(etapa) ?? []).filter((r) => r.situacao !== "indefinida");
      const porSituacao = contar(amostra.map((r) => r.situacao)) as Partial<Record<Situacao, number>>;
      const situacoes = Object.keys(porSituacao) as Situacao[];
      return {
        etapa,
        total: doEtapa.length,
        maisAntiga: maisAntiga(doEtapa),
        amostra: amostra.length,
        porSituacao,
        leitura: situacoes.length === 0 ? "sem amostra" : situacoes.length === 1 ? situacoes[0]! : "misto",
      };
    });
}

/** `nIdReceb` maior é recebimento mais novo; comparado como texto para não perder dígito. */
function maisNovoPrimeiro(a: string, b: string): number {
  return b.length - a.length || (b > a ? 1 : b < a ? -1 : 0);
}

export type Pendentes = {
  quantidade: number;
  /** `false` quando parte da conta é amostra (etapa mista maior que a amostra) ou a listagem parou no teto. */
  exato: boolean;
  /** A emissão do pendente mais antigo ("aaaa-mm-dd") e há quantos dias. */
  maisAntiga: string | null;
  maisAntigaDias: number | null;
  /** Até `quantos` ids de pendentes para o `ConsultarRecebimento`: NF-e (modelo 55) antes de CT-e, o mais novo primeiro. */
  paraConsultar: string[];
};

/**
 * Os pendentes de conferência. Etapa toda pendente na amostra conta inteira
 * (pela listagem); etapa mista conta os pendentes da amostra, e o número vira
 * piso se a amostra não cobriu a etapa.
 */
export function contarPendentes(p: {
  etapas: ResumoDaEtapa[];
  leves: RecebimentoDaLista[];
  amostras: Map<string, RecebimentoDaLista[]>;
  listagemCompleta: boolean;
  agora: Date;
  quantos?: number;
}): Pendentes {
  const doEtapa = porEtapa(p.leves);
  const candidatos: RecebimentoDaLista[] = [];
  let quantidade = 0;
  let exato = p.listagemCompleta;
  for (const e of p.etapas) {
    if (e.leitura === "pendente") {
      const todos = doEtapa.get(e.etapa) ?? [];
      quantidade += todos.length;
      candidatos.push(...todos);
    } else if (e.leitura === "misto") {
      const pend = (p.amostras.get(e.etapa) ?? []).filter((r) => r.situacao === "pendente");
      quantidade += pend.length;
      candidatos.push(...pend);
      if (e.amostra < e.total) exato = false;
    } else if (e.leitura === "sem amostra") {
      exato = false;
    }
  }
  const antiga = maisAntiga(candidatos);
  const unicos = [...new Map(candidatos.filter((r) => r.id).map((r) => [r.id, r])).values()];
  const paraConsultar = unicos
    .sort((a, b) => Number(b.modelo === "55") - Number(a.modelo === "55") || maisNovoPrimeiro(a.id, b.id))
    .slice(0, p.quantos ?? 3)
    .map((r) => r.id);
  return { quantidade, exato, maisAntiga: antiga, maisAntigaDias: antiga ? diasDesde(antiga, p.agora) : null, paraConsultar };
}

// ─── A forma da resposta, mascarada ─────────────────────────────────────────

/** Campos que ficam abertos: paginação e códigos de situação/etapa/modelo. */
const CAMPOS_ABERTOS = new Set([
  "nPagina",
  "nTotalPaginas",
  "nRegistros",
  "nTotalRegistros",
  "cEtapa",
  "cModeloNFe",
  "cAmbienteNFe",
  "cOperacao",
  "cCodStatus",
  "cTipoFrete",
]);

const MAX_EXEMPLO = 60;
const MAX_LINHAS_DA_FORMA = 400;

/** O exemplo sem dado de cliente: campo aberto ou bandeira S/N como veio; o resto, mascarado. */
export function exemploSeguro(campo: string, valor: unknown): string {
  const t = valor === null || valor === undefined ? "" : String(valor);
  const curto = t.length > MAX_EXEMPLO ? `${t.slice(0, MAX_EXEMPLO - 1)}…` : t;
  if (CAMPOS_ABERTOS.has(campo) || /^[SN]$/i.test(t.trim())) return curto;
  return mascarar(curto);
}

export type LinhaDaForma = {
  /** O caminho, com `[]` nas listas: `itensRecebimento[].itensCabec.cCFOP`. */
  caminho: string;
  /** "string", "number", "objeto", "lista (até 3)"… — tipos diferentes no mesmo caminho saem juntos ("number|string"). */
  tipo: string;
  /** O primeiro valor preenchido, mascarado. */
  exemplo: string;
  /** Em quantos lugares o caminho apareceu (um por item da lista) e em quantos veio preenchido. */
  ocorrencias: number;
  preenchidos: number;
};

/**
 * A forma de uma resposta: cada caminho uma vez, com todos os itens das
 * listas juntos (o primeiro item não basta — o item associado e o não
 * associado têm campos diferentes). Diz quantas vezes o caminho apareceu e
 * quantas veio preenchido, e mostra o exemplo mascarado.
 */
export function formaDaResposta(corpo: unknown): LinhaDaForma[] {
  const linhas = new Map<string, LinhaDaForma & { tipos: Set<string>; maiorLista: number }>();
  const registrar = (caminho: string, tipo: string, valor: unknown, tamanho?: number) => {
    let l = linhas.get(caminho);
    if (!l) {
      if (linhas.size >= MAX_LINHAS_DA_FORMA) return;
      l = { caminho, tipo: "", exemplo: "", ocorrencias: 0, preenchidos: 0, tipos: new Set(), maiorLista: 0 };
      linhas.set(caminho, l);
    }
    l.ocorrencias++;
    l.tipos.add(tipo);
    if (tamanho !== undefined) l.maiorLista = Math.max(l.maiorLista, tamanho);
    if (preenchido(valor)) {
      l.preenchidos++;
      if (!l.exemplo && tamanho === undefined && typeof valor !== "object") {
        l.exemplo = exemploSeguro(caminho.split(".").pop()!.replace(/\[\]$/, ""), valor);
      }
    }
  };
  const visitar = (v: unknown, caminho: string) => {
    if (Array.isArray(v)) {
      registrar(caminho || "(raiz)", "lista", v, v.length);
      for (const x of v) visitar(x, `${caminho}[]`);
      return;
    }
    if (v !== null && typeof v === "object") {
      const entradas = Object.entries(v as Obj);
      if (caminho) registrar(caminho, entradas.length === 0 ? "objeto vazio" : "objeto", v);
      for (const [k, x] of entradas) visitar(x, caminho ? `${caminho}.${k}` : k);
      return;
    }
    registrar(caminho || "(raiz)", v === null ? "null" : typeof v, v);
  };
  visitar(corpo, "");
  return [...linhas.values()].map(({ tipos, maiorLista, ...l }) => ({
    ...l,
    tipo: [...tipos].map((t) => (t === "lista" ? `lista (até ${maiorLista})` : t)).join("|"),
  }));
}

/** A forma em linhas de texto, para o terminal. */
export function formaEmTexto(linhas: LinhaDaForma[], recuo = "      "): string[] {
  const largura = Math.min(70, Math.max(10, ...linhas.map((l) => l.caminho.length)));
  const saida = linhas.map((l) => {
    const cont = l.ocorrencias > 1 || l.preenchidos !== l.ocorrencias ? `  (preenchido em ${l.preenchidos} de ${l.ocorrencias})` : "";
    return `${recuo}${l.caminho.padEnd(largura)}  ${l.tipo.padEnd(14)}  ${l.exemplo}${cont}`;
  });
  if (linhas.length >= MAX_LINHAS_DA_FORMA) saida.push(`${recuo}… (cortado em ${MAX_LINHAS_DA_FORMA} caminhos)`);
  return saida;
}

// ─── Os itens e o que a conferência preenche ────────────────────────────────

/** Um item do recebimento, com os blocos abertos. */
type ItemAberto = { cabec: Obj; ajustes: Obj; infoAdic: Obj; bruto: Obj };

function abrirItens(consulta: unknown): ItemAberto[] {
  return lista(obj(consulta).itensRecebimento).map((i) => {
    const bruto = obj(i);
    return { cabec: umObjeto(bruto.itensCabec), ajustes: umObjeto(bruto.itensAjustes), infoAdic: umObjeto(bruto.itensInfoAdic), bruto };
  });
}

/**
 * De onde o campo vem: `nota` é o que a NF-e já traz (o Omie lê do XML) —
 * vazio aí é surpresa; `conferencia` é o que quem recebe decide — vazio aí é
 * o trabalho da conferência.
 */
export type OrigemDoCampo = "nota" | "conferencia";

type CampoDoItem = { chave: string; origem: OrigemDoCampo; ler: (i: ItemAberto) => unknown };
type CampoDoRecebimento = { chave: string; origem: OrigemDoCampo; ler: (r: Obj) => unknown };

export const CAMPOS_DO_ITEM: CampoDoItem[] = [
  { chave: "itensCabec.cCFOP", origem: "nota", ler: (i) => i.cabec.cCFOP },
  { chave: "itensCabec.cNCM", origem: "nota", ler: (i) => i.cabec.cNCM },
  { chave: "itensCabec.nQtdeNFe", origem: "nota", ler: (i) => i.cabec.nQtdeNFe },
  { chave: "itensCabec.cUnidadeNfe", origem: "nota", ler: (i) => i.cabec.cUnidadeNfe },
  { chave: "itensCabec.vTotalItem", origem: "nota", ler: (i) => i.cabec.vTotalItem },
  { chave: "itensCBS", origem: "nota", ler: (i) => i.bruto.itensCBS },
  { chave: "itensIBS", origem: "nota", ler: (i) => i.bruto.itensIBS },
  { chave: "itensCbsIbs.cClassTrib", origem: "nota", ler: (i) => umObjeto(i.bruto.itensCbsIbs).cClassTrib },
  { chave: "itensCabec.nIdProduto (produto do Omie)", origem: "conferencia", ler: (i) => i.cabec.nIdProduto },
  { chave: "itensCabec.nIdPedido (pedido de compra)", origem: "conferencia", ler: (i) => i.cabec.nIdPedido },
  { chave: "itensAjustes.cCFOPEntrada", origem: "conferencia", ler: (i) => i.ajustes.cCFOPEntrada },
  { chave: "itensAjustes.codigo_local_estoque", origem: "conferencia", ler: (i) => i.ajustes.codigo_local_estoque },
  { chave: "itensAjustes.cUnidade", origem: "conferencia", ler: (i) => i.ajustes.cUnidade },
  { chave: "itensAjustes.nQtdeRecebida", origem: "conferencia", ler: (i) => i.ajustes.nQtdeRecebida },
  { chave: "itensInfoAdic.cCategoriaItem", origem: "conferencia", ler: (i) => i.infoAdic.cCategoriaItem },
  { chave: "itensAjustes.itensSitTribEnt", origem: "conferencia", ler: (i) => i.ajustes.itensSitTribEnt ?? i.bruto.itensSitTribEnt },
];

const parcelasDe = (r: Obj): Obj => umObjeto(r.parcelas);
const listaDeParcelas = (r: Obj): Obj[] => lista(parcelasDe(r).parcelasLista).map(obj);

export const CAMPOS_DO_RECEBIMENTO: CampoDoRecebimento[] = [
  { chave: "infoAdicionais.cCategCompra", origem: "conferencia", ler: (r) => umObjeto(r.infoAdicionais).cCategCompra },
  { chave: "infoAdicionais.nIdConta", origem: "conferencia", ler: (r) => umObjeto(r.infoAdicionais).nIdConta },
  { chave: "infoAdicionais.dRegistro", origem: "conferencia", ler: (r) => umObjeto(r.infoAdicionais).dRegistro },
  { chave: "infoAdicionais.nIdProjeto", origem: "conferencia", ler: (r) => umObjeto(r.infoAdicionais).nIdProjeto },
  { chave: "infoAdicionais.nIdComprador", origem: "conferencia", ler: (r) => umObjeto(r.infoAdicionais).nIdComprador },
  { chave: "categorias (rateio)", origem: "conferencia", ler: (r) => r.categorias },
  { chave: "departamentos (rateio)", origem: "conferencia", ler: (r) => r.departamentos },
  { chave: "parcelas.cCodParcela", origem: "conferencia", ler: (r) => parcelasDe(r).cCodParcela },
  { chave: "parcelas.parcelasLista (vencimentos)", origem: "conferencia", ler: (r) => listaDeParcelas(r).map((p) => p.dVencimento) },
  { chave: "parcelasLista.cFormaPagamento", origem: "conferencia", ler: (r) => listaDeParcelas(r).map((p) => p.cFormaPagamento) },
  { chave: "parcelasLista.cTipoDocumento", origem: "conferencia", ler: (r) => listaDeParcelas(r).map((p) => p.cTipoDocumento) },
  { chave: "observacoes.cObs", origem: "conferencia", ler: (r) => umObjeto(r.observacoes).cObs },
];

export type ItemDoRecebimento = {
  /** `itensCabec.nSequencia` (a posição do item na nota, não é dado de cliente). */
  sequencia: string;
  /** `nIdProduto` preenchido: o item já está ligado a um produto do Omie. */
  produtoDoOmie: boolean;
  /** `nIdPedido` preenchido: ligado a um pedido de compra. */
  pedidoDeCompra: boolean;
  /** A ação marcada pelas bandeiras do item. */
  acao: "ignorar" | "cadastrar novo" | "associar existente" | "nenhuma marcada";
  /** Por campo de `CAMPOS_DO_ITEM`, se veio preenchido. */
  campos: Record<string, boolean>;
};

export function itensDoRecebimento(consulta: unknown): ItemDoRecebimento[] {
  return abrirItens(consulta).map((i, n) => ({
    sequencia: texto(i.cabec.nSequencia) || String(n + 1),
    produtoDoOmie: preenchido(i.cabec.nIdProduto),
    pedidoDeCompra: preenchido(i.cabec.nIdPedido),
    acao: ehSim(i.cabec.cIgnorarItem)
      ? "ignorar"
      : ehSim(i.cabec.cAdicionarNovo)
        ? "cadastrar novo"
        : ehSim(i.cabec.cAssociarExistente)
          ? "associar existente"
          : "nenhuma marcada",
    campos: Object.fromEntries(CAMPOS_DO_ITEM.map((c) => [c.chave, preenchido(c.ler(i))])),
  }));
}

export type CampoDaConferencia = { chave: string; nivel: "recebimento" | "item"; origem: OrigemDoCampo; vazios: number; de: number };

/** Em quantos recebimentos (ou itens) consultados cada campo veio vazio. */
export function camposDaConferencia(consultas: unknown[]): CampoDaConferencia[] {
  const recebimentos = consultas.map(obj);
  const itens = consultas.flatMap(abrirItens);
  return [
    ...CAMPOS_DO_RECEBIMENTO.map((c) => ({
      chave: c.chave,
      nivel: "recebimento" as const,
      origem: c.origem,
      vazios: recebimentos.filter((r) => !preenchido(c.ler(r))).length,
      de: recebimentos.length,
    })),
    ...CAMPOS_DO_ITEM.map((c) => ({
      chave: c.chave,
      nivel: "item" as const,
      origem: c.origem,
      vazios: itens.filter((i) => !preenchido(c.ler(i))).length,
      de: itens.length,
    })),
  ];
}

/** Os campos que a conferência terá de preencher: os dela que vieram vazios em algum pendente. */
export function oQueAConferenciaPreenche(campos: CampoDaConferencia[]): CampoDaConferencia[] {
  return campos.filter((c) => c.origem === "conferencia" && c.de > 0 && c.vazios > 0);
}

/** Os campos da nota que vieram vazios — surpresa, porque o Omie lê do XML. */
export function daNotaQueVieramVazios(campos: CampoDaConferencia[]): CampoDaConferencia[] {
  return campos.filter((c) => c.origem === "nota" && c.de > 0 && c.vazios > 0);
}

// ─── O resultado de uma conta ───────────────────────────────────────────────

export type ConsultaDaPrevia = { forma: LinhaDaForma[]; itens: ItemDoRecebimento[] };

export type ResultadoDaConta = {
  companyId: string;
  /** Letra da conta (a mesma App Key, a mesma letra). */
  conta: string;
  /** Outras empresas do Connect com a mesma App Key — lidas uma vez só. */
  mesmaContaQue: string[];
  ligada: boolean;
  /** `nTotalRegistros` da listagem; nulo se não deu para ler. */
  total: number | null;
  /** Quantos a listagem leu, e se parou no teto de páginas. */
  lidos: number;
  listagemCompleta: boolean;
  porModelo: Record<string, number>;
  /** De onde vieram as bandeiras: da própria listagem ou da amostra por etapa. */
  fonteDaSituacao: "listagem" | "amostra por etapa" | "nenhuma";
  etapas: ResumoDaEtapa[];
  pendentes: Omit<Pendentes, "paraConsultar"> | null;
  consultas: ConsultaDaPrevia[];
  conferencia: CampoDaConferencia[];
  /** Por método, a mensagem do Omie (sem dados) quando a leitura falhou. */
  erros: Record<string, string>;
};

export function resultadoVazio(companyId: string, conta: string, ligada: boolean): ResultadoDaConta {
  return {
    companyId,
    conta,
    mesmaContaQue: [],
    ligada,
    total: null,
    lidos: 0,
    listagemCompleta: true,
    porModelo: {},
    fonteDaSituacao: "nenhuma",
    etapas: [],
    pendentes: null,
    consultas: [],
    conferencia: [],
    erros: {},
  };
}

const ROTULO_DO_MODELO: Record<string, string> = { "55": "NF-e", "57": "CT-e", "67": "CT-e OS" };

function situacoesEmTexto(p: Partial<Record<Situacao, number>>): string {
  return (Object.entries(p) as [Situacao, number][]).map(([s, n]) => `${ROTULO_DA_SITUACAO[s]}: ${n}`).join(" · ");
}

/** O relatório de uma conta, em linhas de texto. */
export function relatorioDaConta(r: ResultadoDaConta): string[] {
  const s: string[] = [];
  s.push(`Empresa ${r.companyId}  — conta ${r.conta}${r.ligada ? "" : " (DESLIGADA no Connect)"}`);
  if (r.mesmaContaQue.length > 0) s.push(`  mesma App Key de: ${r.mesmaContaQue.join(", ")} (lida uma vez)`);
  for (const [metodo, erro] of Object.entries(r.erros)) s.push(`  ERRO em ${metodo}: ${erro}`);
  if (r.total === null) {
    s.push("  Recebimentos: não lidos.");
    return s;
  }
  s.push(
    `  Recebimentos de NF-e: ${r.total}${r.listagemCompleta ? "" : ` (a listagem parou no teto: ${r.lidos} lidos — contagens abaixo são piso)`}`
  );
  if (r.total === 0) return s;
  const modelos = Object.entries(r.porModelo).map(([m, n]) => `${ROTULO_DO_MODELO[m] ? `${ROTULO_DO_MODELO[m]} (${m})` : m}: ${n}`);
  s.push(`  por modelo: ${modelos.join(" · ")}`);
  s.push(`  por etapa (as colunas do Omie; o nome de cada uma é configurado na conta) — situação pelas bandeiras do infoCadastro, via ${r.fonteDaSituacao}:`);
  for (const e of r.etapas) {
    const amostra = e.amostra > 0 ? `amostra ${e.amostra}: ${situacoesEmTexto(e.porSituacao)}` : "sem amostra";
    s.push(`    etapa ${e.etapa.padEnd(4)}  ${String(e.total).padStart(5)}  emissão mais antiga ${e.maisAntiga ?? "—"}  · ${amostra}  → ${e.leitura}`);
  }
  if (r.pendentes) {
    const p = r.pendentes;
    s.push(
      `  Pendentes de conferência: ${p.quantidade}${p.exato ? "" : " (piso)"}${
        p.maisAntigaDias !== null ? ` · o mais antigo emitido há ${p.maisAntigaDias} dia(s) (${p.maisAntiga})` : ""
      }`
    );
  }
  r.consultas.forEach((c, n) => {
    s.push(`  ConsultarRecebimento — pendente ${n + 1} de ${r.consultas.length} (forma mascarada):`);
    s.push(...formaEmTexto(c.forma));
    s.push(`    itens: ${c.itens.length}`);
    for (const i of c.itens) {
      const vazios = Object.entries(i.campos).filter(([, ok]) => !ok).map(([k]) => k);
      s.push(
        `      item ${i.sequencia}: ${i.produtoDoOmie ? "ASSOCIADO a produto do Omie" : "SEM produto do Omie"}` +
          `${i.pedidoDeCompra ? " · com pedido de compra" : ""} · ação: ${i.acao}` +
          `${vazios.length > 0 ? ` · vazios: ${vazios.join(", ")}` : ""}`
      );
    }
  });
  if (r.consultas.length > 0) {
    const preencher = oQueAConferenciaPreenche(r.conferencia);
    s.push(`  O que a conferência terá de preencher (vazio nos ${r.consultas.length} pendente(s) consultado(s)):`);
    if (preencher.length === 0) s.push("    nada — todos os campos da conferência já vieram preenchidos.");
    for (const c of preencher) s.push(`    ${c.chave.padEnd(46)} vazio em ${c.vazios} de ${c.de} ${c.nivel === "item" ? "itens" : "recebimentos"}`);
    const daNota = daNotaQueVieramVazios(r.conferencia);
    if (daNota.length > 0) {
      s.push("  Da nota, mas vazios (o Omie lê do XML — conferir se é a nota ou a leitura):");
      for (const c of daNota) s.push(`    ${c.chave.padEnd(46)} vazio em ${c.vazios} de ${c.de} itens`);
    }
  }
  return s;
}

/** O resumo da carteira: uma linha por conta. */
export function resumoDaCarteira(resultados: ResultadoDaConta[]): string[] {
  const com = resultados.filter((r) => (r.total ?? 0) > 0);
  const saida = [
    `Resumo — ${resultados.length} conta(s) do Omie lida(s) (empresas com a mesma App Key contam uma vez); ${com.length} com recebimento de NF-e`,
  ];
  for (const r of resultados) {
    const p = r.pendentes;
    saida.push(
      `  conta ${r.conta.padEnd(3)} empresa ${r.companyId}  recebimentos ${r.total === null ? "não lidos" : r.total}` +
        (p ? `  · pendentes ${p.quantidade}${p.exato ? "" : " (piso)"}${p.maisAntigaDias !== null ? `, o mais antigo há ${p.maisAntigaDias} dia(s)` : ""}` : "")
    );
  }
  return saida;
}
