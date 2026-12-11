// Medição do uso do Omie pela carteira do BPO (Fase 0 do plano do BPO, 03/12/2026).
//
// Funções puras: contar, nas respostas de leitura do Omie, o que cada empresa
// usa — quem chama o Omie é scripts/omie-medir-uso.ts. O resultado responde às
// perguntas feitas ao BPO: que campos da NFS-e a carteira preenche além do que
// o Connect manda hoje (B1), se há NF-e de produto (B2), compras e estoque (B3)
// e produção (B4); e, desde 08/12/2026 (MEL-1150), contratos de serviço (B5),
// contrato, projeto e baixas nos títulos (B6) e bancos e boletos (B7).
//
// Nada daqui guarda ou devolve dado de cliente: só contagens, nomes de campo,
// códigos de etapa, de situação e de banco (o número público da instituição,
// nunca agência nem conta). Mensagem de erro do Omie passa por `semDados`
// antes de sair.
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
//
// Conferidos em 08/12/2026:
//
//   geral/malha            ListarEstruturas → produtosEncontrados[], nTotRegistros
//   servicos/contrato      ListarContratos → contratoCadastro[], total_de_registros,
//                                     total_de_paginas; cabecalho.cCodSit (00 em
//                                     elaboração, 10 ativo, 90 suspenso, 99
//                                     cancelado), cabecalho.cTipoFat (01 mensal,
//                                     02, 03, 06, 12 meses), cabecalho.nDiaFat,
//                                     cabecalho.dVigFinal, infAdic.nCodProj,
//                                     emailCliente.cEnviarBoleto
//   financas/mf            ListarMovimentos → movimentos[], nTotRegistros,
//                                     nTotPaginas; detalhes.nCodCtr, cNumCtr,
//                                     cCodProjeto (o filtro é nCodProjeto),
//                                     cNumBoleto, cTipo, cOrigem, cNatureza,
//                                     dDtConcilia; resumo.cLiquidado
//   financas/contareceber  ListarContasReceber → conta_receber_cadastro[],
//                                     total_de_registros; boleto.cGerado (S/N),
//                                     boleto.cNumBoleto, id_conta_corrente,
//                                     status_titulo (CANCELADO…)
//   geral/contacorrente    ListarContasCorrentes → ListarContasCorrentes[],
//                                     total_de_registros; codigo_banco,
//                                     tipo_conta_corrente, inativo, cobr_sn
//                                     (cobrança bancária), bol_sn (emite boleto),
//                                     pix_sn, cnab_esp (espécie da remessa CNAB)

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

// ─── Páginas e distribuições ────────────────────────────────────────────────

/**
 * Uma página de listagem: os itens, quantas páginas há e o total de registros
 * (o primeiro dos campos que vier número; `null` se a resposta não disser).
 */
export function paginaDaListagem(
  corpo: unknown,
  nomeDaLista: string,
  camposDePaginas: string[],
  camposDeTotal: string[]
): { itens: unknown[]; totalDePaginas: number; total: number | null } {
  const o = obj(corpo);
  let totalDePaginas = 1;
  for (const c of camposDePaginas) {
    const n = numero(o[c]);
    if (n !== null && n > 0) {
      totalDePaginas = Math.floor(n);
      break;
    }
  }
  let total: number | null = null;
  for (const c of camposDeTotal) {
    const n = numero(o[c]);
    if (n !== null && n >= 0) {
      total = Math.floor(n);
      break;
    }
  }
  return { itens: lista(o[nomeDaLista]), totalDePaginas, total };
}

/** Soma uma ocorrência de `chave` na distribuição. */
function somar(dist: Record<string, number>, chave: string, quanto = 1): void {
  dist[chave] = (dist[chave] ?? 0) + quanto;
}

/** Junta distribuições (das várias contas) numa só. */
export function somarDistribuicoes(dists: Record<string, number>[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const d of dists) for (const [k, v] of Object.entries(d)) somar(total, k, v);
  return total;
}

/** A chave mais frequente (empate: a menor), ou `null` numa distribuição vazia. */
export function maisComum(dist: Record<string, number>): string | null {
  const entradas = Object.entries(dist).filter(([, v]) => v > 0);
  if (entradas.length === 0) return null;
  entradas.sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return entradas[0][0];
}

/** "chave (rótulo): n · …", da mais frequente para a menos. */
export function distribuicaoEmTexto(dist: Record<string, number>, rotulo: (chave: string) => string | undefined = () => undefined): string {
  const entradas = Object.entries(dist).filter(([, v]) => v > 0);
  if (entradas.length === 0) return "—";
  entradas.sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return entradas
    .map(([k, v]) => {
      const r = rotulo(k);
      return `${k}${r ? ` (${r})` : ""}: ${v}`;
    })
    .join(" · ");
}

// ─── B5 · Contratos de serviço ──────────────────────────────────────────────

export const SITUACAO_DO_CONTRATO: Record<string, string> = { "00": "em elaboração", "10": "ativo", "90": "suspenso", "99": "cancelado" };
export const FREQUENCIA_DO_CONTRATO: Record<string, string> = { "01": "mensal", "02": "bimestral", "03": "trimestral", "06": "semestral", "12": "anual" };
export const SEM_CODIGO = "(vazio)";

export type MedicaoDeContratos = {
  /** Total de contratos da conta (`total_de_registros`), em qualquer situação. */
  total: number;
  lidos: number;
  /** Por `cCodSit`. */
  porSituacao: Record<string, number>;
  /** `cCodSit` 10. */
  ativos: number;
  /** Ativos com `dVigFinal` já passada (o Omie ainda os mostra como ativos). */
  ativosComVigenciaVencida: number;
  /** Dos ativos, por `cTipoFat`. */
  frequenciaDosAtivos: Record<string, number>;
  /** Dos ativos, por `nDiaFat`. */
  diaDeFaturamentoDosAtivos: Record<string, number>;
  /** Ativos com `emailCliente.cEnviarBoleto` = S. */
  ativosQueEnviamBoleto: number;
  /** Ativos com projeto (`infAdic.nCodProj`). */
  ativosComProjeto: number;
};

/** "aaaa-mm-dd" de uma data "dd/mm/aaaa" do Omie, ou `null`. */
function diaDaData(v: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(v));
  if (!m || m[1] === "00" || m[2] === "00" || m[3] === "0000") return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Conta os contratos lidos de `ListarContratos`. `hoje` é "aaaa-mm-dd" — para
 * a vigência vencida. `total` é o da resposta; sem ele, os lidos.
 */
export function medirContratos(contratos: unknown[], total: number | null, hoje: string): MedicaoDeContratos {
  const m: MedicaoDeContratos = {
    total: total ?? contratos.length,
    lidos: contratos.length,
    porSituacao: {},
    ativos: 0,
    ativosComVigenciaVencida: 0,
    frequenciaDosAtivos: {},
    diaDeFaturamentoDosAtivos: {},
    ativosQueEnviamBoleto: 0,
    ativosComProjeto: 0,
  };
  for (const bruto of contratos) {
    const c = obj(bruto);
    const cab = umObjeto(c.cabecalho);
    const situacao = texto(cab.cCodSit).slice(0, 2) || SEM_CODIGO;
    somar(m.porSituacao, situacao);
    if (situacao !== "10") continue;
    m.ativos++;
    const fim = diaDaData(cab.dVigFinal);
    if (fim && fim < hoje) m.ativosComVigenciaVencida++;
    somar(m.frequenciaDosAtivos, texto(cab.cTipoFat).slice(0, 2) || SEM_CODIGO);
    const dia = numero(cab.nDiaFat);
    somar(m.diaDeFaturamentoDosAtivos, dia !== null && dia > 0 ? String(Math.floor(dia)) : SEM_CODIGO);
    if (ehSim(umObjeto(c.emailCliente).cEnviarBoleto)) m.ativosQueEnviamBoleto++;
    if (preenchido(umObjeto(c.infAdic).nCodProj)) m.ativosComProjeto++;
  }
  return m;
}

// ─── B6 · Títulos (contrato e projeto) e baixas ─────────────────────────────

export type MedicaoDosTitulos = {
  /** Títulos com vencimento na janela (`nTotRegistros`), ou `null`. */
  total: number | null;
  /** Lidos na amostra (só movimento com `nCodTitulo`). */
  lidos: number;
  aReceber: number;
  aPagar: number;
  /** `nCodCtr` ou `cNumCtr` preenchido. */
  comContrato: number;
  aReceberComContrato: number;
  /** `cCodProjeto` preenchido. */
  comProjeto: number;
  /** A receber com `cNumBoleto`. */
  aReceberComBoleto: number;
  /** `resumo.cLiquidado` = S. */
  liquidados: number;
  /** Dos a receber, por `cTipo` (código do tipo de documento: BOL, PIX…). */
  tiposDeDocumentoAReceber: Record<string, number>;
  /** Por `cOrigem` (código de 4 letras de onde veio o lançamento). */
  origens: Record<string, number>;
};

/** Os títulos de uma amostra de `ListarMovimentos` (sem `cTpLancamento`). */
export function medirTitulos(movimentos: unknown[], total: number | null): MedicaoDosTitulos {
  const m: MedicaoDosTitulos = {
    total,
    lidos: 0,
    aReceber: 0,
    aPagar: 0,
    comContrato: 0,
    aReceberComContrato: 0,
    comProjeto: 0,
    aReceberComBoleto: 0,
    liquidados: 0,
    tiposDeDocumentoAReceber: {},
    origens: {},
  };
  for (const bruto of movimentos) {
    const d = obj(obj(bruto).detalhes);
    if (!preenchido(d.nCodTitulo)) continue;
    m.lidos++;
    const receber = texto(d.cNatureza).toUpperCase() === "R";
    if (receber) m.aReceber++;
    else if (texto(d.cNatureza).toUpperCase() === "P") m.aPagar++;
    const contrato = preenchido(d.nCodCtr) || preenchido(d.cNumCtr);
    if (contrato) m.comContrato++;
    if (contrato && receber) m.aReceberComContrato++;
    if (preenchido(d.cCodProjeto)) m.comProjeto++;
    if (receber && preenchido(d.cNumBoleto)) m.aReceberComBoleto++;
    if (ehSim(obj(obj(bruto).resumo).cLiquidado)) m.liquidados++;
    if (receber) somar(m.tiposDeDocumentoAReceber, texto(d.cTipo).slice(0, 5).toUpperCase() || SEM_CODIGO);
    somar(m.origens, texto(d.cOrigem).slice(0, 4).toUpperCase() || SEM_CODIGO);
  }
  return m;
}

export type MedicaoDasBaixas = {
  /** Baixas com pagamento na janela (`nTotRegistros`), ou `null`. */
  total: number | null;
  lidas: number;
  deRecebimento: number;
  dePagamento: number;
  /** Com `dDtConcilia`: conferidas com o extrato no Omie. */
  conciliadas: number;
  /** Por `cOrigem`. */
  origens: Record<string, number>;
};

/** As baixas de uma amostra de `ListarMovimentos` com `cTpLancamento: "BX"`. */
export function medirBaixas(movimentos: unknown[], total: number | null): MedicaoDasBaixas {
  const m: MedicaoDasBaixas = { total, lidas: 0, deRecebimento: 0, dePagamento: 0, conciliadas: 0, origens: {} };
  for (const bruto of movimentos) {
    const d = obj(obj(bruto).detalhes);
    m.lidas++;
    const natureza = texto(d.cNatureza).toUpperCase();
    if (natureza === "R") m.deRecebimento++;
    else if (natureza === "P") m.dePagamento++;
    if (preenchido(d.dDtConcilia)) m.conciliadas++;
    somar(m.origens, texto(d.cOrigem).slice(0, 4).toUpperCase() || SEM_CODIGO);
  }
  return m;
}

// ─── B7 · Bancos e boletos ──────────────────────────────────────────────────

/** Nome das instituições mais comuns, pelo número público (Bacen). As outras saem só pelo número. */
export const NOME_DO_BANCO: Record<string, string> = {
  "001": "Banco do Brasil",
  "004": "BNB",
  "021": "Banestes",
  "033": "Santander",
  "037": "Banpará",
  "041": "Banrisul",
  "047": "Banese",
  "070": "BRB",
  "077": "Inter",
  "085": "Ailos",
  "104": "Caixa",
  "133": "Cresol",
  "136": "Unicred",
  "197": "Stone",
  "208": "BTG",
  "212": "Original",
  "237": "Bradesco",
  "260": "Nubank",
  "290": "PagBank",
  "323": "Mercado Pago",
  "336": "C6",
  "341": "Itaú",
  "380": "PicPay",
  "389": "Mercantil",
  "403": "Cora",
  "422": "Safra",
  "655": "Votorantim",
  "748": "Sicredi",
  "756": "Sicoob",
};

export const SEM_BANCO = "(sem banco)";

/** O código do banco com 3 dígitos, ou `SEM_BANCO`. */
function codigoDoBanco(v: unknown): string {
  const d = texto(v).replace(/\D/g, "");
  return d ? d.padStart(3, "0").slice(-3) : SEM_BANCO;
}

/** Tipos de `tipo_conta_corrente` que não são conta em banco: caixinha, cartão, adiantamento, mútuo, carteira virtual. */
const TIPOS_FORA_DE_BANCO = new Set(["CX", "AC", "AD", "CR", "MT", "CV"]);

export type MedicaoDasContasCorrentes = {
  total: number;
  ativas: number;
  /** Das ativas, por `tipo_conta_corrente`. */
  porTipo: Record<string, number>;
  /** Das ativas em banco (sem caixinha, cartão etc.), por código do banco. */
  bancos: Record<string, number>;
  /** Ativas com `cobr_sn` = S (cobrança bancária). */
  comCobranca: number;
  /** Ativas com `bol_sn` = S (emite boleto). */
  comBoleto: number;
  /** Ativas com `pix_sn` = S. */
  comPix: number;
  /** Ativas com `cnab_esp` preenchida (espécie da remessa CNAB). */
  comEspecieCnab: number;
  /** Das ativas com cobrança ou boleto, por código do banco. */
  bancosComCobranca: Record<string, number>;
};

/** As contas de `ListarContasCorrentes` (todas as páginas). */
export function medirContasCorrentes(contas: unknown[]): MedicaoDasContasCorrentes {
  const m: MedicaoDasContasCorrentes = {
    total: contas.length,
    ativas: 0,
    porTipo: {},
    bancos: {},
    comCobranca: 0,
    comBoleto: 0,
    comPix: 0,
    comEspecieCnab: 0,
    bancosComCobranca: {},
  };
  for (const bruta of contas) {
    const c = obj(bruta);
    if (ehSim(c.inativo)) continue;
    m.ativas++;
    const tipo = texto(c.tipo_conta_corrente).toUpperCase().slice(0, 2) || SEM_CODIGO;
    somar(m.porTipo, tipo);
    const banco = codigoDoBanco(c.codigo_banco);
    if (!TIPOS_FORA_DE_BANCO.has(tipo)) somar(m.bancos, banco);
    const cobranca = ehSim(c.cobr_sn);
    const boleto = ehSim(c.bol_sn);
    if (cobranca) m.comCobranca++;
    if (boleto) m.comBoleto++;
    if (ehSim(c.pix_sn)) m.comPix++;
    if (preenchido(c.cnab_esp)) m.comEspecieCnab++;
    if (cobranca || boleto) somar(m.bancosComCobranca, banco);
  }
  return m;
}

/** O código do banco de cada conta corrente (`nCodCC` → banco), ativa ou não. */
export function bancoPorConta(contas: unknown[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const bruta of contas) {
    const c = obj(bruta);
    const id = texto(c.nCodCC);
    if (id) mapa.set(id, codigoDoBanco(c.codigo_banco));
  }
  return mapa;
}

export type MedicaoDasContasAReceber = {
  /** Contas a receber emitidas na janela (`total_de_registros`), ou `null`. */
  total: number | null;
  lidas: number;
  /** `status_titulo` CANCELADO: fora das contas abaixo. */
  canceladas: number;
  /** `boleto.cGerado` = S, ou número de boleto. */
  comBoletoGerado: number;
  /** Das com boleto, por banco da conta corrente do título. */
  bancosDosBoletos: Record<string, number>;
  /** Das não canceladas, por `codigo_tipo_documento`. */
  tiposDeDocumento: Record<string, number>;
};

export const CONTA_NAO_ACHADA = "(conta não achada)";

/** As contas a receber de `ListarContasReceber`; `bancos` vem de `bancoPorConta`. */
export function medirContasAReceber(contas: unknown[], total: number | null, bancos: Map<string, string>): MedicaoDasContasAReceber {
  const m: MedicaoDasContasAReceber = { total, lidas: contas.length, canceladas: 0, comBoletoGerado: 0, bancosDosBoletos: {}, tiposDeDocumento: {} };
  for (const bruta of contas) {
    const c = obj(bruta);
    if (texto(c.status_titulo).toUpperCase() === "CANCELADO") {
      m.canceladas++;
      continue;
    }
    somar(m.tiposDeDocumento, texto(c.codigo_tipo_documento).slice(0, 5).toUpperCase() || SEM_CODIGO);
    const boleto = umObjeto(c.boleto);
    if (!ehSim(boleto.cGerado) && !preenchido(boleto.cNumBoleto)) continue;
    m.comBoletoGerado++;
    const conta = texto(c.id_conta_corrente);
    somar(m.bancosDosBoletos, (conta && bancos.get(conta)) || CONTA_NAO_ACHADA);
  }
  return m;
}

/** O rótulo de um código de banco: o nome, se for dos conhecidos. */
export const nomeDoBanco = (codigo: string): string | undefined => NOME_DO_BANCO[codigo];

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
  /** Estruturas de produto (`ListarEstruturas`): a "malha" que a ordem de produção consome. */
  estruturas: Contagem;
  contratos: MedicaoDeContratos | null;
  /** Amostra dos títulos com vencimento nos últimos 90 dias. */
  titulos: MedicaoDosTitulos | null;
  /** Amostra das baixas com pagamento nos últimos 90 dias. */
  baixas: MedicaoDasBaixas | null;
  contasCorrentes: MedicaoDasContasCorrentes | null;
  /** Amostra das contas a receber emitidas nos últimos 90 dias. */
  contasAReceber: MedicaoDasContasAReceber | null;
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
    estruturas: null,
    contratos: null,
    titulos: null,
    baixas: null,
    contasCorrentes: null,
    contasAReceber: null,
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
  saida.push(linha("Estruturas de produto (total)", contagemEmTexto(r.estruturas, r.erros.ListarEstruturas)));

  saida.push("  B5 · Contratos de serviço");
  const ct = r.contratos;
  if (!ct) {
    saida.push(linha("Contratos (total)", contagemEmTexto(null, r.erros.ListarContratos)));
  } else {
    saida.push(linha("Contratos (total, qualquer situação)", String(ct.total) + (ct.lidos < ct.total ? ` (lidos ${ct.lidos})` : "")));
    if (ct.lidos > 0) {
      saida.push(linha("  por situação", distribuicaoEmTexto(ct.porSituacao, (k) => SITUACAO_DO_CONTRATO[k])));
      saida.push(linha("Ativos", `${ct.ativos}${ct.ativosComVigenciaVencida > 0 ? ` (${ct.ativosComVigenciaVencida} com a vigência já vencida)` : ""}`));
    }
    if (ct.ativos > 0) {
      saida.push(linha("  frequência de faturamento", distribuicaoEmTexto(ct.frequenciaDosAtivos, (k) => FREQUENCIA_DO_CONTRATO[k])));
      saida.push(linha("  dia de faturamento", distribuicaoEmTexto(ct.diaDeFaturamentoDosAtivos)));
      saida.push(linha("  enviam boleto por e-mail", `${ct.ativosQueEnviamBoleto}  (${percentual(ct.ativosQueEnviamBoleto, ct.ativos)})`));
      saida.push(linha("  com projeto", `${ct.ativosComProjeto}  (${percentual(ct.ativosComProjeto, ct.ativos)})`));
    }
  }

  saida.push("  B6 · Títulos (vencimento nos últimos 90 dias) e baixas");
  const t = r.titulos;
  if (!t) {
    saida.push(linha("Títulos", contagemEmTexto(null, r.erros.ListarMovimentos)));
  } else {
    saida.push(linha("Títulos na janela (total)", `${t.total ?? "?"}; lidos na amostra: ${t.lidos} (${t.aReceber} a receber, ${t.aPagar} a pagar)`));
    if (t.lidos > 0) {
      saida.push(linha("  de contrato (nCodCtr/cNumCtr)", `${t.comContrato}  (${percentual(t.comContrato, t.lidos)}); a receber: ${t.aReceberComContrato} de ${t.aReceber}`));
      saida.push(linha("  com projeto (cCodProjeto)", `${t.comProjeto}  (${percentual(t.comProjeto, t.lidos)})`));
      saida.push(linha("  a receber com nº de boleto", `${t.aReceberComBoleto} de ${t.aReceber}  (${percentual(t.aReceberComBoleto, t.aReceber)})`));
      saida.push(linha("  liquidados", `${t.liquidados}  (${percentual(t.liquidados, t.lidos)})`));
      saida.push(linha("  tipo de documento (a receber)", distribuicaoEmTexto(t.tiposDeDocumentoAReceber)));
      saida.push(linha("  origem do lançamento", distribuicaoEmTexto(t.origens)));
    }
  }
  const b = r.baixas;
  if (!b) {
    saida.push(linha("Baixas", contagemEmTexto(null, r.erros["ListarMovimentos BX"])));
  } else {
    saida.push(linha("Baixas nos últimos 90 dias (total)", `${b.total ?? "?"}; lidas na amostra: ${b.lidas} (${b.deRecebimento} de recebimento, ${b.dePagamento} de pagamento)`));
    if (b.lidas > 0) {
      saida.push(linha("  conciliadas no Omie (dDtConcilia)", `${b.conciliadas}  (${percentual(b.conciliadas, b.lidas)})`));
      saida.push(linha("  origem da baixa", distribuicaoEmTexto(b.origens)));
    }
  }

  saida.push("  B7 · Bancos e boletos");
  const cc = r.contasCorrentes;
  if (!cc) {
    saida.push(linha("Contas correntes", contagemEmTexto(null, r.erros.ListarContasCorrentes)));
  } else {
    saida.push(linha("Contas correntes ativas", `${cc.ativas} de ${cc.total}; por tipo: ${distribuicaoEmTexto(cc.porTipo)}`));
    saida.push(linha("  bancos (contas ativas em banco)", distribuicaoEmTexto(cc.bancos, nomeDoBanco)));
    saida.push(linha("  com cobrança bancária (cobr_sn)", String(cc.comCobranca)));
    saida.push(linha("  que emitem boleto (bol_sn)", String(cc.comBoleto)));
    saida.push(linha("  que emitem PIX (pix_sn)", String(cc.comPix)));
    saida.push(linha("  com espécie CNAB (cnab_esp)", String(cc.comEspecieCnab)));
    saida.push(linha("  bancos das contas com cobrança/boleto", distribuicaoEmTexto(cc.bancosComCobranca, nomeDoBanco)));
  }
  const cr = r.contasAReceber;
  if (!cr) {
    saida.push(linha("Contas a receber", contagemEmTexto(null, r.erros.ListarContasReceber)));
  } else {
    const validas = cr.lidas - cr.canceladas;
    saida.push(linha("Contas a receber emitidas em 90 dias", `${cr.total ?? "?"}; lidas na amostra: ${cr.lidas} (${cr.canceladas} cancelada(s))`));
    if (validas > 0) {
      saida.push(linha("  com boleto gerado (boleto.cGerado)", `${cr.comBoletoGerado} de ${validas}  (${percentual(cr.comBoletoGerado, validas)})`));
      saida.push(linha("  banco dos boletos", distribuicaoEmTexto(cr.bancosDosBoletos, nomeDoBanco)));
      saida.push(linha("  tipo de documento", distribuicaoEmTexto(cr.tiposDeDocumento)));
    }
  }
  return saida;
}

export type LinhaDoResumo = { item: string; usam: number; medidas: number };

/**
 * Quantas contas usam cada coisa. Empresas com a mesma App Key contam uma vez
 * (`resultados` já vem com uma por conta). `medidas` é quantas contas deu para
 * medir naquele item — a diferença para o total é "não medido".
 */
export function resumoDaCarteira(resultados: ResultadoDaEmpresa[]): { contas: number; linhas: LinhaDoResumo[]; agregados: AgregadosDaCarteira } {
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
  contar("Produção: estruturas de produto", (r) => r.estruturas);
  contar("Contratos: algum contrato de serviço", (r) => r.contratos?.total ?? null);
  contar("Contratos: algum contrato ativo", (r) => r.contratos?.ativos ?? null);
  contar("Títulos: algum título de contrato (90 dias)", (r) => r.titulos?.comContrato ?? null);
  contar("Títulos: algum título com projeto (90 dias)", (r) => r.titulos?.comProjeto ?? null);
  contar("Baixas: alguma baixa nos últimos 90 dias", (r) => r.baixas?.total ?? r.baixas?.lidas ?? null);
  contar("Baixas: alguma conciliada no Omie", (r) => r.baixas?.conciliadas ?? null);
  contar("Bancos: conta com cobrança bancária (cobr_sn)", (r) => r.contasCorrentes?.comCobranca ?? null);
  contar("Bancos: conta que emite boleto (bol_sn)", (r) => r.contasCorrentes?.comBoleto ?? null);
  contar("Boletos: conta a receber com boleto gerado (90 dias)", (r) => r.contasAReceber?.comBoletoGerado ?? null);
  return { contas: resultados.length, linhas, agregados: agregadosDaCarteira(resultados) };
}

export type AgregadosDaCarteira = {
  titulosLidos: number;
  titulosComContrato: number;
  titulosComProjeto: number;
  aReceberLidos: number;
  aReceberComNumeroDeBoleto: number;
  contratosAtivos: number;
  frequenciaDosContratosAtivos: Record<string, number>;
  diaDosContratosAtivos: Record<string, number>;
  baixasLidas: number;
  baixasConciliadas: number;
  origensDasBaixas: Record<string, number>;
  contasAReceberLidas: number;
  contasAReceberComBoleto: number;
  /** Por código do banco, em quantas contas do Omie ele aparece (conta ativa em banco). */
  contasDoOmiePorBanco: Record<string, number>;
  /** Por código do banco, em quantas contas do Omie há conta com cobrança ou boleto nele. */
  contasDoOmieComCobrancaPorBanco: Record<string, number>;
  /** Por código do banco, quantos boletos da amostra saíram por ele (todas as contas). */
  boletosPorBanco: Record<string, number>;
};

/** Os números somados de toda a carteira: frações dos títulos, contratos e bancos. */
export function agregadosDaCarteira(resultados: ResultadoDaEmpresa[]): AgregadosDaCarteira {
  const soma = (f: (r: ResultadoDaEmpresa) => number | undefined) => resultados.reduce((s, r) => s + (f(r) ?? 0), 0);
  const presenca = (f: (r: ResultadoDaEmpresa) => Record<string, number> | undefined) =>
    somarDistribuicoes(resultados.map((r) => Object.fromEntries(Object.entries(f(r) ?? {}).filter(([, v]) => v > 0).map(([k]) => [k, 1]))));
  const naoCanceladas = (r: ResultadoDaEmpresa) => (r.contasAReceber ? r.contasAReceber.lidas - r.contasAReceber.canceladas : 0);
  return {
    titulosLidos: soma((r) => r.titulos?.lidos),
    titulosComContrato: soma((r) => r.titulos?.comContrato),
    titulosComProjeto: soma((r) => r.titulos?.comProjeto),
    aReceberLidos: soma((r) => r.titulos?.aReceber),
    aReceberComNumeroDeBoleto: soma((r) => r.titulos?.aReceberComBoleto),
    contratosAtivos: soma((r) => r.contratos?.ativos),
    frequenciaDosContratosAtivos: somarDistribuicoes(resultados.map((r) => r.contratos?.frequenciaDosAtivos ?? {})),
    diaDosContratosAtivos: somarDistribuicoes(resultados.map((r) => r.contratos?.diaDeFaturamentoDosAtivos ?? {})),
    baixasLidas: soma((r) => r.baixas?.lidas),
    baixasConciliadas: soma((r) => r.baixas?.conciliadas),
    origensDasBaixas: somarDistribuicoes(resultados.map((r) => r.baixas?.origens ?? {})),
    contasAReceberLidas: soma(naoCanceladas),
    contasAReceberComBoleto: soma((r) => r.contasAReceber?.comBoletoGerado),
    contasDoOmiePorBanco: presenca((r) => r.contasCorrentes?.bancos),
    contasDoOmieComCobrancaPorBanco: presenca((r) => r.contasCorrentes?.bancosComCobranca),
    boletosPorBanco: somarDistribuicoes(resultados.map((r) => r.contasAReceber?.bancosDosBoletos ?? {})),
  };
}

export function resumoEmTexto(resumo: { contas: number; linhas: LinhaDoResumo[]; agregados?: AgregadosDaCarteira }): string[] {
  const largura = Math.max(...resumo.linhas.map((l) => l.item.length), 20) + 2;
  const saida = [
    `Resumo da carteira — ${resumo.contas} conta(s) do Omie medida(s) (empresas com a mesma App Key contam uma vez)`,
    `  ${"Item".padEnd(largura)}usam  de medidas`,
    ...resumo.linhas.map(
      (l) => `  ${l.item.padEnd(largura)}${String(l.usam).padStart(4)}  de ${l.medidas}${l.medidas < resumo.contas ? `  (${resumo.contas - l.medidas} não medida(s))` : ""}`
    ),
  ];
  const a = resumo.agregados;
  if (!a) return saida;
  const l = (rotulo: string, valor: string) => `  ${rotulo.padEnd(largura)}${valor}`;
  saida.push(
    "",
    "Somados na carteira (amostras de 90 dias)",
    l("Títulos de contrato", `${a.titulosComContrato} de ${a.titulosLidos}  (${percentual(a.titulosComContrato, a.titulosLidos)})`),
    l("Títulos com projeto", `${a.titulosComProjeto} de ${a.titulosLidos}  (${percentual(a.titulosComProjeto, a.titulosLidos)})`),
    l("A receber com nº de boleto (títulos)", `${a.aReceberComNumeroDeBoleto} de ${a.aReceberLidos}  (${percentual(a.aReceberComNumeroDeBoleto, a.aReceberLidos)})`),
    l("Contas a receber com boleto gerado", `${a.contasAReceberComBoleto} de ${a.contasAReceberLidas}  (${percentual(a.contasAReceberComBoleto, a.contasAReceberLidas)})`),
    l("Boletos por banco", distribuicaoEmTexto(a.boletosPorBanco, nomeDoBanco)),
    l("Contas do Omie por banco", distribuicaoEmTexto(a.contasDoOmiePorBanco, nomeDoBanco)),
    l("… com cobrança/boleto nesse banco", distribuicaoEmTexto(a.contasDoOmieComCobrancaPorBanco, nomeDoBanco)),
    l("Contratos ativos", String(a.contratosAtivos)),
    l("  frequência", distribuicaoEmTexto(a.frequenciaDosContratosAtivos, (k) => FREQUENCIA_DO_CONTRATO[k])),
    l("  dia de faturamento", distribuicaoEmTexto(a.diaDosContratosAtivos)),
    l("Baixas conciliadas no Omie", `${a.baixasConciliadas} de ${a.baixasLidas}  (${percentual(a.baixasConciliadas, a.baixasLidas)})`),
    l("  origem das baixas", distribuicaoEmTexto(a.origensDasBaixas))
  );
  return saida;
}

// ─── CSV ────────────────────────────────────────────────────────────────────

const celula = (v: unknown): string => {
  const t = v === null || v === undefined ? "" : String(v);
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const dist = (d: Record<string, number> | undefined): string =>
  Object.entries(d ?? {})
    .filter(([, v]) => v > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(" | ");

/** As colunas do CSV: uma linha por conta do Omie, separador ";" (o do Excel em português). */
export const COLUNAS_DO_CSV: { coluna: string; valor: (r: ResultadoDaEmpresa) => unknown }[] = [
  { coluna: "empresa_id", valor: (r) => r.companyId },
  { coluna: "conta", valor: (r) => r.conta },
  { coluna: "mesma_app_key_de", valor: (r) => r.mesmaContaQue.join(" ") },
  { coluna: "ligada", valor: (r) => (r.ligada ? "S" : "N") },
  { coluna: "os_lidas", valor: (r) => r.nfse?.osLidas },
  { coluna: "pedidos_de_venda", valor: (r) => r.pedidosDeVenda.total },
  { coluna: "nfe_saida_90d", valor: (r) => r.nfeDeSaida90Dias.total },
  { coluna: "pedidos_de_compra", valor: (r) => r.pedidosDeCompra },
  { coluna: "recebimentos_de_nfe", valor: (r) => r.recebimentosDeNfe },
  { coluna: "estoque_produtos", valor: (r) => r.estoque.total },
  { coluna: "ordens_de_producao", valor: (r) => r.ordensDeProducao },
  { coluna: "estruturas", valor: (r) => r.estruturas },
  { coluna: "contratos_total", valor: (r) => r.contratos?.total },
  { coluna: "contratos_ativos", valor: (r) => r.contratos?.ativos },
  { coluna: "contratos_frequencia", valor: (r) => dist(r.contratos?.frequenciaDosAtivos) },
  { coluna: "contratos_dia", valor: (r) => dist(r.contratos?.diaDeFaturamentoDosAtivos) },
  { coluna: "contratos_enviam_boleto", valor: (r) => r.contratos?.ativosQueEnviamBoleto },
  { coluna: "titulos_90d_total", valor: (r) => r.titulos?.total },
  { coluna: "titulos_lidos", valor: (r) => r.titulos?.lidos },
  { coluna: "titulos_a_receber", valor: (r) => r.titulos?.aReceber },
  { coluna: "titulos_de_contrato", valor: (r) => r.titulos?.comContrato },
  { coluna: "titulos_com_projeto", valor: (r) => r.titulos?.comProjeto },
  { coluna: "titulos_a_receber_com_n_boleto", valor: (r) => r.titulos?.aReceberComBoleto },
  { coluna: "titulos_tipo_documento_receber", valor: (r) => dist(r.titulos?.tiposDeDocumentoAReceber) },
  { coluna: "baixas_90d_total", valor: (r) => r.baixas?.total },
  { coluna: "baixas_lidas", valor: (r) => r.baixas?.lidas },
  { coluna: "baixas_conciliadas", valor: (r) => r.baixas?.conciliadas },
  { coluna: "baixas_origem", valor: (r) => dist(r.baixas?.origens) },
  { coluna: "contas_correntes_ativas", valor: (r) => r.contasCorrentes?.ativas },
  { coluna: "bancos", valor: (r) => dist(r.contasCorrentes?.bancos) },
  { coluna: "contas_com_cobranca", valor: (r) => r.contasCorrentes?.comCobranca },
  { coluna: "contas_com_boleto", valor: (r) => r.contasCorrentes?.comBoleto },
  { coluna: "contas_com_especie_cnab", valor: (r) => r.contasCorrentes?.comEspecieCnab },
  { coluna: "bancos_com_cobranca", valor: (r) => dist(r.contasCorrentes?.bancosComCobranca) },
  { coluna: "contas_a_receber_90d_total", valor: (r) => r.contasAReceber?.total },
  { coluna: "contas_a_receber_lidas", valor: (r) => (r.contasAReceber ? r.contasAReceber.lidas - r.contasAReceber.canceladas : undefined) },
  { coluna: "contas_a_receber_com_boleto", valor: (r) => r.contasAReceber?.comBoletoGerado },
  { coluna: "bancos_dos_boletos", valor: (r) => dist(r.contasAReceber?.bancosDosBoletos) },
  { coluna: "nao_medido", valor: (r) => Object.keys(r.erros).join(" | ") },
];

/** O CSV da carteira (com cabeçalho e BOM, para o Excel abrir em UTF-8). */
export function csvDaCarteira(resultados: ResultadoDaEmpresa[]): string {
  const linhas = [COLUNAS_DO_CSV.map((c) => c.coluna).join(";"), ...resultados.map((r) => COLUNAS_DO_CSV.map((c) => celula(c.valor(r))).join(";"))];
  return `﻿${linhas.join("\r\n")}\r\n`;
}
