// Medição do uso do Omie pela carteira do BPO (Fase 0 do plano do BPO, 03/12/2026).
//
// Funções puras: contar, nas respostas de leitura do Omie, o que cada empresa
// usa — quem chama o Omie é scripts/omie-medir-uso.ts. O resultado responde às
// perguntas feitas ao BPO: que campos da NFS-e a carteira preenche além do que
// o Connect manda hoje (B1), se há NF-e de produto (B2), compras e estoque (B3)
// e produção (B4).
//
// Nada daqui guarda ou devolve dado de cliente: só contagens, nomes de campo e
// códigos de etapa. Mensagem de erro do Omie passa por `semDados` antes de sair.
//
// ── De onde vieram os nomes ─────────────────────────────────────────────────
//
// Da documentação pública de cada módulo (app.omie.com.br/api/v1/{módulo}/,
// conferida em 03/12/2026), e não de resposta real — tudo é lido de forma
// defensiva: lista ausente conta zero, campo ausente conta "não preenchido".
//
//   servicos/os            ListarOS → osCadastro[] (o formato do ConsultarOS),
//                                     total_de_registros, total_de_paginas
//   produtos/pedido        ListarPedidos → pedido_venda_produto[].cabecalho.etapa,
//                                     total_de_registros
//   produtos/nfconsultar   ListarNF → nfCadastro[], total_de_registros
//                                     (filtros dEmiInicial/dEmiFinal e tpNF)
//   produtos/pedidocompra  PesquisarPedCompra → pedidos_pesquisa[], nTotalRegistros
//   produtos/recebimentonfe ListarRecebimentos → recebimentos[], nTotalRegistros
//   estoque/consulta       ListarPosEstoque → produtos[].nSaldo, nTotRegistros
//   produtos/op            ListarOrdemProducao → cadastros[], total_de_registros

import { ErroDoOmie } from "./cliente";
import { dataDoOmie, ehPaginaVazia } from "./emissao";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
/** Lista, ou o objeto sozinho como lista de um: a documentação chama alguns blocos de "array" e mostra objeto. */
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
/** Objeto, ou o primeiro objeto de uma lista. */
const umObjeto = (v: unknown): Obj => (Array.isArray(v) ? obj(v.find((x) => x && typeof x === "object")) : obj(v));

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const ehSim = (v: unknown): boolean => texto(v).toUpperCase() === "S";

/**
 * O campo está preenchido: diferente de vazio, de zero (também "0,00",
 * "000" e "00/00/0000") e de "N". Lista conta se algum item estiver
 * preenchido; objeto, se algum campo dele estiver.
 */
export function preenchido(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.some(preenchido);
  if (typeof v === "object") return Object.values(v as Obj).some(preenchido);
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) && v !== 0;
  const t = String(v).trim();
  if (!t || t.toUpperCase() === "N") return false;
  return !/^[0\s/\-.,:]+$/.test(t);
}

// ─── NFS-e: os campos do IncluirOS que o Connect não manda ──────────────────

/** Um item da OS, com o bloco de impostos já aberto. */
type ItemDaOS = { item: Obj; impostos: Obj };

/** A OS aberta nos blocos que a medição lê. */
type OsAberta = { cab: Obj; info: Obj; email: Obj; adic: Obj; cadastro: Obj; departamentos: unknown[]; parcelas: unknown[]; itens: ItemDaOS[] };

function abrirOS(bruta: unknown): OsAberta {
  const os = obj(bruta);
  return {
    cab: umObjeto(os.Cabecalho),
    info: umObjeto(os.InformacoesAdicionais),
    email: umObjeto(os.Email),
    adic: umObjeto(umObjeto(os.InformacoesAdicionais).DetalhesNfse),
    cadastro: umObjeto(os.InfoCadastro),
    departamentos: lista(os.Departamentos),
    parcelas: lista(os.Parcelas).filter(preenchido),
    itens: lista(os.ServicosPrestados).map((i) => ({ item: obj(i), impostos: umObjeto(obj(i).impostos) })),
  };
}

/** Campo de código (tributação, CST, classificação, NBS): "00" é código, e conta. */
const temCodigo = (v: unknown): boolean => texto(v) !== "" && texto(v).toUpperCase() !== "N";
const algumItem =(os: OsAberta, teste: (i: ItemDaOS) => boolean): boolean => os.itens.some(teste);
const maiorQueZero = (v: unknown): boolean => (numero(v) ?? 0) > 0;

export type CampoDaOS = { chave: string; teste: (os: OsAberta) => boolean };

/**
 * Os campos do `IncluirOS` que `parametrosDoIncluirOS` (./emissao.ts) não
 * manda, na ordem da pergunta B1. A OS conta quando o campo aparece preenchido
 * nela — no item, basta um item.
 *
 * Atenção ao ler o resultado: o item da OS "assume as informações do cadastro
 * de serviço" (documentação do Omie). Tributação, retenções, alíquota, CST e
 * NBS podem aparecer em toda OS só porque estão no cadastro do serviço — o
 * número diz que a carteira usa aquilo, e não que alguém digitou na OS.
 */
export const CAMPOS_DA_OS: CampoDaOS[] = [
  { chave: "Cabecalho.cCodParc", teste: (os) => preenchido(os.cab.cCodParc) },
  { chave: "Cabecalho.nQtdeParc > 1", teste: (os) => (numero(os.cab.nQtdeParc) ?? 0) > 1 },
  { chave: "Cabecalho.nCodVend", teste: (os) => preenchido(os.cab.nCodVend) },
  { chave: "Cabecalho.nCodCtr", teste: (os) => preenchido(os.cab.nCodCtr) },
  { chave: "Departamentos", teste: (os) => preenchido(os.departamentos) },
  { chave: "Email.cEnviarPara", teste: (os) => preenchido(os.email.cEnviarPara) },
  { chave: "Email.cEnvBoleto", teste: (os) => preenchido(os.email.cEnvBoleto) },
  { chave: "Email.cEnvPix", teste: (os) => preenchido(os.email.cEnvPix) },
  { chave: "Email.cEnvLink", teste: (os) => preenchido(os.email.cEnvLink) },
  { chave: "InformacoesAdicionais.nCodCC", teste: (os) => preenchido(os.info.nCodCC) },
  { chave: "InformacoesAdicionais.cNumPedido", teste: (os) => preenchido(os.info.cNumPedido) },
  { chave: "InformacoesAdicionais.cNumContrato", teste: (os) => preenchido(os.info.cNumContrato) },
  { chave: "InformacoesAdicionais.cContato", teste: (os) => preenchido(os.info.cContato) },
  { chave: "InformacoesAdicionais.cDadosAdicNF", teste: (os) => preenchido(os.info.cDadosAdicNF) },
  { chave: "InformacoesAdicionais.nCodProj", teste: (os) => preenchido(os.info.nCodProj) },
  { chave: "InformacoesAdicionais.cCidPrestServ", teste: (os) => preenchido(os.info.cCidPrestServ) },
  { chave: "InformacoesAdicionais.dDataRps", teste: (os) => preenchido(os.info.dDataRps) },
  { chave: "InformacoesAdicionais.DetalhesNfse.cCidIncidencia", teste: (os) => preenchido(os.adic.cCidIncidencia) },
  { chave: "Parcelas com mais de 1", teste: (os) => os.parcelas.length > 1 },
  { chave: "ServicosPrestados com mais de 1 item", teste: (os) => os.itens.length > 1 },
  { chave: "ServicosPrestados.nQtde ≠ 1", teste: (os) => algumItem(os, ({ item }) => numero(item.nQtde) !== null && numero(item.nQtde) !== 1) },
  { chave: "ServicosPrestados.cTribServ", teste: (os) => algumItem(os, ({ item }) => temCodigo(item.cTribServ)) },
  { chave: 'ServicosPrestados.cRetemISS = "S"', teste: (os) => algumItem(os, ({ item }) => ehSim(item.cRetemISS)) },
  { chave: "ServicosPrestados.impostos.nAliqISS", teste: (os) => algumItem(os, ({ impostos }) => maiorQueZero(impostos.nAliqISS)) },
  { chave: 'ServicosPrestados.impostos.cRetemIRRF = "S"', teste: (os) => algumItem(os, ({ impostos }) => ehSim(impostos.cRetemIRRF)) },
  { chave: 'ServicosPrestados.impostos.cRetemPIS = "S"', teste: (os) => algumItem(os, ({ impostos }) => ehSim(impostos.cRetemPIS)) },
  { chave: 'ServicosPrestados.impostos.cRetemCOFINS = "S"', teste: (os) => algumItem(os, ({ impostos }) => ehSim(impostos.cRetemCOFINS)) },
  { chave: 'ServicosPrestados.impostos.cRetemCSLL = "S"', teste: (os) => algumItem(os, ({ impostos }) => ehSim(impostos.cRetemCSLL)) },
  { chave: 'ServicosPrestados.impostos.cRetemINSS = "S"', teste: (os) => algumItem(os, ({ impostos }) => ehSim(impostos.cRetemINSS)) },
  { chave: "ServicosPrestados.nValorDesconto > 0", teste: (os) => algumItem(os, ({ item }) => maiorQueZero(item.nValorDesconto)) },
  { chave: "ServicosPrestados.DeducoesIss", teste: (os) => algumItem(os, ({ item }) => preenchido(item.DeducoesIss)) },
  { chave: "ServicosPrestados.cDadosAdicItem", teste: (os) => algumItem(os, ({ item }) => preenchido(item.cDadosAdicItem)) },
  { chave: "ServicosPrestados.cNbs", teste: (os) => algumItem(os, ({ item }) => temCodigo(item.cNbs)) },
  { chave: "ServicosPrestados.impostos.cCST", teste: (os) => algumItem(os, ({ impostos }) => temCodigo(impostos.cCST)) },
  { chave: "ServicosPrestados.impostos.cClassTrib", teste: (os) => algumItem(os, ({ impostos }) => temCodigo(impostos.cClassTrib)) },
];

/** "aaaa-mm" de uma data "dd/mm/aaaa" do Omie, ou `null`. */
export function mesDaData(v: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(v));
  if (!m || m[2] === "00" || m[3] === "0000") return null;
  return `${m[3]}-${m[2]}`;
}

export type MedicaoDaNfse = {
  osLidas: number;
  canceladas: number;
  /** De onde vieram os blocos: da própria listagem ou de um `ConsultarOS` por OS. */
  fonte: "ListarOS" | "ConsultarOS";
  /** Por campo de `CAMPOS_DA_OS`, em quantas OS ele aparece preenchido. */
  campos: Record<string, number>;
  /** OS com `dDataRps` e data de faturamento (`InfoCadastro.dDtFat`), e quantas delas em meses diferentes. */
  dataRps: { comAsDuasDatas: number; mesDiferente: number };
};

export function medirOS(oss: unknown[], fonte: MedicaoDaNfse["fonte"]): MedicaoDaNfse {
  const campos: Record<string, number> = Object.fromEntries(CAMPOS_DA_OS.map((c) => [c.chave, 0]));
  let canceladas = 0;
  let comAsDuasDatas = 0;
  let mesDiferente = 0;
  for (const bruta of oss) {
    const os = abrirOS(bruta);
    if (ehSim(os.cadastro.cCancelada)) canceladas++;
    for (const c of CAMPOS_DA_OS) if (c.teste(os)) campos[c.chave]++;
    const rps = mesDaData(os.info.dDataRps);
    const fat = mesDaData(os.cadastro.dDtFat);
    if (rps && fat) {
      comAsDuasDatas++;
      if (rps !== fat) mesDiferente++;
    }
  }
  return { osLidas: oss.length, canceladas, fonte, campos, dataRps: { comAsDuasDatas, mesDiferente } };
}

const codigoDaOS = (os: unknown): string => texto(umObjeto(obj(os).Cabecalho).nCodOS);

/** `nCodOS` maior é OS mais nova; comparado como texto para não perder dígito. */
function maisNovaPrimeiro(a: string, b: string): number {
  return b.length - a.length || (b > a ? 1 : b < a ? -1 : 0);
}

/** Uma página de `ListarOS`: as OS como vieram e quantas páginas há. */
export function paginaDeOS(corpo: unknown): { oss: Obj[]; totalDePaginas: number } {
  const o = obj(corpo);
  const n = numero(o.total_de_paginas);
  return { oss: lista(o.osCadastro).map(obj), totalDePaginas: n && n > 0 ? Math.floor(n) : 1 };
}

/** As OS das páginas lidas, sem repetir, a mais nova primeiro, até `limite`. */
export function juntarOS(paginas: Obj[][], limite: number): Obj[] {
  const porCodigo = new Map<string, Obj>();
  const semCodigo: Obj[] = [];
  for (const os of paginas.flat()) {
    const cod = codigoDaOS(os);
    if (!cod) semCodigo.push(os);
    else if (!porCodigo.has(cod)) porCodigo.set(cod, os);
  }
  const ordenadas = [...porCodigo.keys()].sort(maisNovaPrimeiro).map((c) => porCodigo.get(c)!);
  return [...ordenadas, ...semCodigo].slice(0, limite);
}

/**
 * A listagem trouxe os blocos da OS? Se nenhuma OS tem `ServicosPrestados` nem
 * `InformacoesAdicionais`, a medição precisa do `ConsultarOS` de cada uma.
 * Sem OS nenhuma, não há o que consultar.
 */
export function trazOsBlocos(oss: Obj[]): boolean {
  if (oss.length === 0) return true;
  return oss.some((os) => "ServicosPrestados" in os || "InformacoesAdicionais" in os);
}

/** Os `nCodOS` (como número, que é o que o `ConsultarOS` pede) das OS listadas. */
export function codigosParaConsultar(oss: Obj[]): number[] {
  return oss.map(codigoDaOS).filter((c) => /^\d{1,15}$/.test(c) && !/^0+$/.test(c)).map(Number);
}

// ─── Totais das outras listagens ────────────────────────────────────────────

/**
 * O total de registros de uma listagem, pelo primeiro dos `campos` que vier
 * número. Sem total na resposta, o tamanho da lista — que só é o total quando
 * há uma página só; com mais, vale como piso (`piso: true`).
 */
export function totalDaListagem(corpo: unknown, campos: string[], nomeDaLista: string): { total: number; piso: boolean } {
  const o = obj(corpo);
  for (const c of campos) {
    const n = numero(o[c]);
    if (n !== null && n >= 0) return { total: Math.floor(n), piso: false };
  }
  return { total: lista(o[nomeDaLista]).length, piso: true };
}

export const SEM_ETAPA = "(sem etapa)";

/** As etapas (`cabecalho.etapa`) dos pedidos de venda de uma página de `ListarPedidos`. */
export function etapasDosPedidos(corpo: unknown): string[] {
  return lista(obj(corpo).pedido_venda_produto).map((p) => texto(umObjeto(obj(p).cabecalho).etapa).slice(0, 4) || SEM_ETAPA);
}

/** Contagem por etapa, em ordem de código. */
export function contarPorEtapa(etapas: string[]): Record<string, number> {
  const cont = new Map<string, number>();
  for (const e of etapas) cont.set(e, (cont.get(e) ?? 0) + 1);
  return Object.fromEntries([...cont.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/** Uma página de `ListarPosEstoque`: total de produtos e quantos desta página têm saldo diferente de zero. */
export function estoqueDaPagina(corpo: unknown): { total: number; lidosNaPagina: number; comSaldoNaPagina: number } {
  const produtos = lista(obj(corpo).produtos).map(obj);
  const comSaldo = produtos.filter((p) => {
    const saldo = numero(p.nSaldo) ?? numero(p.fisico);
    return saldo !== null && saldo !== 0;
  }).length;
  return { total: totalDaListagem(corpo, ["nTotRegistros"], "produtos").total, lidosNaPagina: produtos.length, comSaldoNaPagina: comSaldo };
}

/**
 * NF-e de saída emitidas a partir de `desde` ("aaaa-mm-dd") numa página de
 * `ListarNF` lida sem filtro de data — o caminho de reserva, se o Omie recusar
 * o filtro. É piso: só a primeira página.
 */
export function notasDeSaidaDesde(corpo: unknown, desde: string): number {
  return lista(obj(corpo).nfCadastro).filter((n) => {
    const ide = umObjeto(obj(n).ide);
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(ide.dEmi));
    return texto(ide.tpNF) === "1" && m !== null && `${m[3]}-${m[2]}-${m[1]}` >= desde;
  }).length;
}

/** A janela dos últimos `dias` até hoje, nas duas formas: a do Omie ("dd/mm/aaaa") e "aaaa-mm-dd". */
export function janelaDeDias(agora: Date, dias: number): { de: string; ate: string; desde: string } {
  const inicio = new Date(agora.getTime() - dias * 86_400_000);
  const de = dataDoOmie(inicio);
  const [d, m, a] = de.split("/");
  return { de, ate: dataDoOmie(agora), desde: `${a}-${m}-${d}` };
}

// ─── Erros ──────────────────────────────────────────────────────────────────

/**
 * Lista vazia: o Omie recusa a listagem em vez de mandar a lista vazia
 * ("Não existem registros para a página [1]!"; a de ordens de produção diz que
 * "a listagem é recusada" quando nada atende). Conta zero.
 */
export function ehListaVazia(err: unknown): boolean {
  if (ehPaginaVazia(err)) return true;
  return err instanceof ErroDoOmie && /n[aã]o (existem|h[aá]) registros|nenhum(a)? (registro|ordem|pedido|nota|recebimento|produto)/i.test(err.message);
}

/** A mensagem de erro sem o que pode ser dado de cliente: e-mail e sequências longas de dígitos. */
export function semDados(mensagem: string): string {
  return mensagem
    .replace(/[^\s@]+@[^\s@]+/g, "x@x")
    .replace(/\d[\d./-]{6,}\d/g, "9…9")
    .slice(0, 200);
}

// ─── O resultado de uma empresa e o da carteira ─────────────────────────────

/** Uma contagem, ou `null` quando não deu para medir (o motivo fica em `erros`). */
export type Contagem = number | null;

export type ResultadoDaEmpresa = {
  companyId: string;
  /** Letra da conta (a mesma App Key, a mesma letra). */
  conta: string;
  /** Outras empresas do Connect com a mesma App Key — medidas uma vez só. */
  mesmaContaQue: string[];
  ligada: boolean;
  nfse: MedicaoDaNfse | null;
  pedidosDeVenda: { total: Contagem; lidos: number; porEtapa: Record<string, number> };
  /** `soPrimeiraPagina`: o filtro de data foi recusado, e o número é piso da 1ª página. */
  nfeDeSaida90Dias: { total: Contagem; soPrimeiraPagina: boolean };
  pedidosDeCompra: Contagem;
  recebimentosDeNfe: Contagem;
  estoque: { total: Contagem; lidosNaPagina: number; comSaldoNaPagina: number };
  ordensDeProducao: Contagem;
  /** Por método, a mensagem do Omie (sem dados) quando a leitura falhou. */
  erros: Record<string, string>;
};

export function resultadoVazio(companyId: string, conta: string, ligada: boolean): ResultadoDaEmpresa {
  return {
    companyId,
    conta,
    mesmaContaQue: [],
    ligada,
    nfse: null,
    pedidosDeVenda: { total: null, lidos: 0, porEtapa: {} },
    nfeDeSaida90Dias: { total: null, soPrimeiraPagina: false },
    pedidosDeCompra: null,
    recebimentosDeNfe: null,
    estoque: { total: null, lidosNaPagina: 0, comSaldoNaPagina: 0 },
    ordensDeProducao: null,
    erros: {},
  };
}

export function percentual(parte: number, todo: number): string {
  return todo > 0 ? `${Math.round((parte / todo) * 100)}%` : "—";
}

const contagemEmTexto = (c: Contagem, erro?: string): string => (c === null ? `não medido${erro ? ` (${erro})` : ""}` : String(c));

/** A tabela de uma empresa, em linhas de texto. */
export function tabelaDaEmpresa(r: ResultadoDaEmpresa): string[] {
  const largura = Math.max(...CAMPOS_DA_OS.map((c) => c.chave.length), 44) + 2;
  const linha = (rotulo: string, valor: string) => `    ${rotulo.padEnd(largura)}${valor}`;
  const saida: string[] = [];
  saida.push(`Empresa ${r.companyId}  — conta ${r.conta}${r.ligada ? "" : " (DESLIGADA no Connect)"}`);
  if (r.mesmaContaQue.length > 0) saida.push(`  mesma App Key de: ${r.mesmaContaQue.join(", ")} (medida uma vez)`);

  saida.push("  B1 · NFS-e (campos do IncluirOS que o Connect não manda)");
  if (!r.nfse) {
    saida.push(linha("OS lidas", contagemEmTexto(null, r.erros.ListarOS)));
  } else {
    const n = r.nfse;
    saida.push(linha("OS lidas", `${n.osLidas} (via ${n.fonte}; ${n.canceladas} cancelada(s))`));
    if (n.osLidas > 0) {
      saida.push(linha("Campo", "OS  (% das lidas)"));
      for (const c of CAMPOS_DA_OS) saida.push(linha(c.chave, `${String(n.campos[c.chave] ?? 0).padStart(3)}  (${percentual(n.campos[c.chave] ?? 0, n.osLidas)})`));
      saida.push(
        linha("dDataRps em mês ≠ do faturamento", `${String(n.dataRps.mesDiferente).padStart(3)}  de ${n.dataRps.comAsDuasDatas} OS com as duas datas`)
      );
    }
  }

  saida.push("  B2 · NF-e de produto");
  const pv = r.pedidosDeVenda;
  saida.push(linha("Pedidos de venda (total)", contagemEmTexto(pv.total, r.erros.ListarPedidos)));
  if (pv.lidos > 0) {
    const etapas = Object.entries(pv.porEtapa).map(([e, q]) => `${e}: ${q}`).join(" · ");
    saida.push(linha(`  por etapa, nos ${pv.lidos} mais recentes`, etapas));
  }
  saida.push(
    linha(
      "NF-e de saída, últimos 90 dias",
      contagemEmTexto(r.nfeDeSaida90Dias.total, r.erros.ListarNF) + (r.nfeDeSaida90Dias.soPrimeiraPagina ? " (piso: só a 1ª página, sem filtro de data)" : "")
    )
  );

  saida.push("  B3 · Compras e estoque");
  saida.push(linha("Pedidos de compra (total)", contagemEmTexto(r.pedidosDeCompra, r.erros.PesquisarPedCompra)));
  saida.push(linha("Recebimentos de NF-e (total)", contagemEmTexto(r.recebimentosDeNfe, r.erros.ListarRecebimentos)));
  saida.push(
    linha(
      "Estoque: produtos na posição (total)",
      contagemEmTexto(r.estoque.total, r.erros.ListarPosEstoque) +
        (r.estoque.total !== null ? `; com saldo ≠ 0 na 1ª página: ${r.estoque.comSaldoNaPagina} de ${r.estoque.lidosNaPagina}` : "")
    )
  );

  saida.push("  B4 · Produção");
  saida.push(linha("Ordens de produção (total)", contagemEmTexto(r.ordensDeProducao, r.erros.ListarOrdemProducao)));
  return saida;
}

export type LinhaDoResumo = { item: string; usam: number; medidas: number };

/**
 * Quantas contas usam cada coisa. Empresas com a mesma App Key contam uma vez
 * (`resultados` já vem com uma por conta). `medidas` é quantas contas deu para
 * medir naquele item — a diferença para o total é "não medido".
 */
export function resumoDaCarteira(resultados: ResultadoDaEmpresa[]): { contas: number; linhas: LinhaDoResumo[] } {
  const linhas: LinhaDoResumo[] = [];
  const contar = (item: string, medida: (r: ResultadoDaEmpresa) => number | null) => {
    const valores = resultados.map(medida).filter((v): v is number => v !== null);
    linhas.push({ item, usam: valores.filter((v) => v > 0).length, medidas: valores.length });
  };
  contar("NFS-e: emite OS (alguma OS lida)", (r) => r.nfse?.osLidas ?? null);
  for (const c of CAMPOS_DA_OS) contar(`NFS-e: ${c.chave}`, (r) => (r.nfse ? r.nfse.campos[c.chave] ?? 0 : null));
  contar("NFS-e: dDataRps em mês ≠ do faturamento", (r) => r.nfse?.dataRps.mesDiferente ?? null);
  contar("NF-e: pedidos de venda", (r) => r.pedidosDeVenda.total);
  contar("NF-e: NF-e de saída nos últimos 90 dias", (r) => r.nfeDeSaida90Dias.total);
  contar("Compras: pedidos de compra", (r) => r.pedidosDeCompra);
  contar("Compras: recebimentos de NF-e", (r) => r.recebimentosDeNfe);
  contar("Estoque: produto com saldo ≠ 0 (1ª página)", (r) => (r.estoque.total === null ? null : r.estoque.comSaldoNaPagina));
  contar("Produção: ordens de produção", (r) => r.ordensDeProducao);
  return { contas: resultados.length, linhas };
}

export function resumoEmTexto(resumo: { contas: number; linhas: LinhaDoResumo[] }): string[] {
  const largura = Math.max(...resumo.linhas.map((l) => l.item.length), 20) + 2;
  return [
    `Resumo da carteira — ${resumo.contas} conta(s) do Omie medida(s) (empresas com a mesma App Key contam uma vez)`,
    `  ${"Item".padEnd(largura)}usam  de medidas`,
    ...resumo.linhas.map(
      (l) => `  ${l.item.padEnd(largura)}${String(l.usam).padStart(4)}  de ${l.medidas}${l.medidas < resumo.contas ? `  (${resumo.contas - l.medidas} não medida(s))` : ""}`
    ),
  ];
}
