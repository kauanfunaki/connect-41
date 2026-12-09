// Os campos da OS que o BPO usa no Omie além do mínimo da Nova NFS-e
// (MEL-999, lote 1, 04/12/2026): retenções, condição de pagamento e conta
// corrente, dados da nota e e-mail.
//
// Funções puras, usadas pela tela (o formulário, a prévia, os resumos) e pelo
// servidor (a validação que vale e o `IncluirOS`). Quem fala com o Omie é
// ./emissaoServidor.ts.
//
// ── A regra de cada grupo ───────────────────────────────────────────────────
//
// Grupo não informado não vai ao Omie, e vale o que vale hoje: o cadastro do
// serviço (retenções) e a configuração da conta (e-mail). Os grupos vêm
// preenchidos pela última OS não cancelada **do mesmo tomador** — retenção é
// do tomador, e a de outro tomador não serve de sugestão. Sem OS dele, ficam em
// branco.
//
// ── De onde vieram os nomes ─────────────────────────────────────────────────
//
// Da documentação pública de servicos/os (o tipo `osCadastro`, relida em
// 04/12/2026) e de produtos/formaspagvendas (`ListarFormasPagVendas` →
// `cadastros[]` com `cCodigo`, `cDescricao`, `nQtdeParc`), e não de resposta
// real. Como em ./emissao.ts, tudo é lido de forma defensiva.
//
// - Retenções: `cRetemISS` mora no item; `nAliqISS`, `cRetemIRRF`/`nAliqIRRF`
//   e os de PIS, COFINS, CSLL e INSS moram em `ServicosPrestados[].impostos`.
//   A documentação diz que a alíquota de IRRF, PIS, COFINS, CSLL e INSS é
//   obrigatória quando `cUtilizaValorImposto` não é "S" — por isso a alíquota
//   vai sempre que existe, e o imposto retido não sai sem ela.
// - Condição de pagamento: `Cabecalho.cCodParc`. O código "999" (parcelas
//   customizadas) pede `lista_parcelas`, que é do lote 2: fica fora da lista.
// - Conta corrente: `InformacoesAdicionais.nCodCC`.
// - Dados da nota: `cDadosAdicNF` (texto), `cNumPedido` (30), `cNumContrato`
//   (20), `cCidPrestServ` (40) e `DetalhesNfse.cCidIncidencia` (40, "NOME DA
//   CIDADE (UF)" ou o código IBGE de 7 dígitos).
// - E-mail: `Email.cEnviarPara` (texto; o separador não está na documentação,
//   por isso vai como a pessoa escreveu), `cEnvLink`, e `cEnvBoleto` ou
//   `cEnvPix` — só um dos dois.
//
// ── O que o MEL-1292 juntou (retorno do BPO no CHA-21, 09/12/2026) ──────────
//
// Conferido na documentação pública de servicos/os
// (https://app.omie.com.br/api/v1/servicos/os/, tipo `osCadastro`, lida em
// 09/12/2026), e não em resposta real:
//
// - Projeto: `InformacoesAdicionais.nCodProj` (inteiro) — o `codigo` de
//   geral/projetos, que o espelho grava em `FinanceProject.omieCode`.
// - Departamentos: `Departamentos[]` na raiz da OS, com `cCodDepto` (40, o
//   `codigo` de geral/departamentos, em `CostCenter.omieCode`), `nPerc`,
//   `nValor` e `nValorFixo` ("S"/"N"). A documentação não diz se a soma dos
//   percentuais precisa fechar 100: o Connect exige, que é o que o rateio quer
//   dizer. Vai só o percentual, com `nValorFixo` "N" — o Omie distribui o valor.
// - Reforma tributária, no item: `cNbs` (9) e, em `impostos`, `cCST` (3, a
//   CST do IBS/CBS), `cClassTrib` (6), `cIndOPer` (6, o indicador de
//   operação), `nAliqIbsUf`, `nAliqIbsMun`, `nAliqCbs`, `nPercReducaoIbsUf`,
//   `nPercReducaoIbsMun` e `nPercReducaoCbs`. Em branco, a documentação diz que
//   valem o cadastro do serviço ou a configuração padrão da reforma no Omie.
//   Os valores de IBS e CBS (`nValorIbsUf`, `nValorCbs`, `nBaseCalcIbsCbs`…)
//   são "apenas para consulta": não se mandam.
// - Valor aproximado dos tributos (Lei 12.741/2012): em `impostos`,
//   `nAliqFederalIBPT`, `nAliqEstadualIBPT` e `nAliqMunicipalIBPT` — a carga
//   aproximada em percentual, como a tabela do IBPT publica. O Omie não tem
//   campo para o valor em reais: ele sai das alíquotas.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const umObjeto = (v: unknown): Obj => (Array.isArray(v) ? obj(v.find((x) => x && typeof x === "object")) : obj(v));
const ehSim = (v: unknown): boolean => texto(v).toUpperCase() === "S";
function codigo(v: unknown): string | null {
  const t = texto(v);
  return /^\d{1,20}$/.test(t) && !/^0+$/.test(t) ? t : null;
}
function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

// ─── Os impostos retidos ────────────────────────────────────────────────────

export const IMPOSTOS_RETIDOS = ["ISS", "IRRF", "PIS", "COFINS", "CSLL", "INSS"] as const;
export type ImpostoRetido = (typeof IMPOSTOS_RETIDOS)[number];

/** O código de pagamento que pede a lista de parcelas — fica para o lote 2. */
export const CONDICAO_CUSTOMIZADA = "999";

// ─── O formulário ───────────────────────────────────────────────────────────

/** A reforma tributária do item, como está na tela (MEL-1292). */
export type CamposDaReforma = {
  /** `cNbs`: 9 dígitos, com ou sem os pontos ("1.0101.11.00"). */
  nbs: string;
  /** `cCST` do IBS/CBS: 3 dígitos. */
  cst: string;
  /** `cClassTrib`: 6 dígitos. */
  classTrib: string;
  /** `cIndOPer`: 6 dígitos. */
  indOperacao: string;
  aliqIbsUf: string;
  aliqIbsMun: string;
  aliqCbs: string;
  reducaoIbsUf: string;
  reducaoIbsMun: string;
  reducaoCbs: string;
};

/** As alíquotas aproximadas do IBPT (Lei 12.741/2012), em percentual. */
export type CamposDosTributos = { federal: string; estadual: string; municipal: string };

/** Uma linha do rateio por departamento: o `cCodDepto` e o percentual digitado. */
export type LinhaDeDepartamento = { codigo: string; percentual: string };

/** Os campos dos grupos como estão na tela. */
export type CamposDasOpcoes = {
  /** O grupo Retenções vai na nota. Falso: vale o cadastro do serviço no Omie. */
  retencoesInformadas: boolean;
  retencoes: Record<ImpostoRetido, { retem: boolean; aliquota: string }>;
  /** `cCodParc`; vazio: o padrão do Omie. */
  condicaoPagamento: string;
  /** `nCodCC`; vazio: o padrão do Omie. */
  contaCorrente: string;
  dadosAdicionais: string;
  numeroPedido: string;
  numeroContrato: string;
  cidadePrestacao: string;
  cidadeIncidencia: string;
  /** O grupo E-mail vai na nota. Falso: vale o que a conta do Omie faz ao faturar. */
  emailInformado: boolean;
  emailPara: string;
  emailLink: boolean;
  emailCobranca: "" | "boleto" | "pix";
  /** `nCodProj` — o código do projeto no Omie; vazio: sem projeto (MEL-1292). */
  projeto: string;
  /** O rateio por departamento; vazio: sem departamento (MEL-1292). */
  departamentos: LinhaDeDepartamento[];
  /** O grupo Reforma tributária vai na nota. Falso: vale o cadastro do serviço no Omie. */
  reformaInformada: boolean;
  reforma: CamposDaReforma;
  /** O grupo Tributos aproximados vai na nota. Falso: vale o que o Omie já faz. */
  tributosInformados: boolean;
  tributos: CamposDosTributos;
};

function retencoesVazias(): CamposDasOpcoes["retencoes"] {
  return Object.fromEntries(IMPOSTOS_RETIDOS.map((i) => [i, { retem: false, aliquota: "" }])) as CamposDasOpcoes["retencoes"];
}

export function reformaVazia(): CamposDaReforma {
  return { nbs: "", cst: "", classTrib: "", indOperacao: "", aliqIbsUf: "", aliqIbsMun: "", aliqCbs: "", reducaoIbsUf: "", reducaoIbsMun: "", reducaoCbs: "" };
}

export function tributosVazios(): CamposDosTributos {
  return { federal: "", estadual: "", municipal: "" };
}

export function opcoesVazias(): CamposDasOpcoes {
  return {
    retencoesInformadas: false,
    retencoes: retencoesVazias(),
    condicaoPagamento: "",
    contaCorrente: "",
    dadosAdicionais: "",
    numeroPedido: "",
    numeroContrato: "",
    cidadePrestacao: "",
    cidadeIncidencia: "",
    emailInformado: false,
    emailPara: "",
    emailLink: false,
    emailCobranca: "",
    projeto: "",
    departamentos: [],
    reformaInformada: false,
    reforma: reformaVazia(),
    tributosInformados: false,
    tributos: tributosVazios(),
  };
}

/** 2.5 → "2,50"; o formato do campo de alíquota. */
export function aliquotaParaCampo(n: number): string {
  return n.toFixed(2).replace(".", ",");
}

/** "2,5" ou "2.5" → 2.5; vazio → null; fora de 0–100 ou ilegível → NaN. */
export function aliquotaDoCampo(t: string): number | null {
  const s = t.trim().replace("%", "").trim();
  if (!s) return null;
  if (!/^\d{1,3}([.,]\d{1,4})?$/.test(s)) return Number.NaN;
  const n = Number(s.replace(",", "."));
  return n >= 0 && n <= 100 ? n : Number.NaN;
}

// ─── A validação ────────────────────────────────────────────────────────────

/** As opções conferidas — só o que vai ao Omie. Grupo nulo não vai. */
export type OpcoesDaNfse = {
  retencoes: Record<ImpostoRetido, { retem: boolean; aliquota: number | null }> | null;
  condicaoPagamento: string | null;
  contaCorrente: string | null;
  dadosAdicionais: string | null;
  numeroPedido: string | null;
  numeroContrato: string | null;
  cidadePrestacao: string | null;
  cidadeIncidencia: string | null;
  email: { para: string | null; link: boolean; cobranca: "boleto" | "pix" | null } | null;
  /** `nCodProj`. */
  projeto: string | null;
  /** O rateio, com os percentuais fechando 100. */
  departamentos: { codigo: string; percentual: number }[] | null;
  reforma: {
    nbs: string | null;
    cst: string | null;
    classTrib: string | null;
    indOperacao: string | null;
    aliqIbsUf: number | null;
    aliqIbsMun: number | null;
    aliqCbs: number | null;
    reducaoIbsUf: number | null;
    reducaoIbsMun: number | null;
    reducaoCbs: number | null;
  } | null;
  tributos: { federal: number | null; estadual: number | null; municipal: number | null } | null;
};

export const MAXIMO_DOS_DADOS_ADICIONAIS = 2000;
/** Linhas de rateio por departamento numa nota — folga sobre o que a carteira usa. */
export const MAXIMO_DE_DEPARTAMENTOS = 20;
/** O `cCodDepto` (string40) como o Omie o tem. */
const CODIGO_DO_DEPARTAMENTO = /^[0-9A-Za-z._\-/]{1,40}$/;

/** "1.0101.11.00" ou "101011100" → "101011100"; vazio → ""; fora do formato → null. */
export function nbsDoCampo(t: string): string | null {
  const s = t.trim();
  if (!s) return "";
  if (!/^[\d.\s]+$/.test(s)) return null;
  const d = s.replace(/\D/g, "");
  return d.length === 9 ? d : null;
}

/** "101011100" → "1.0101.11.00", o jeito que a tabela da NBS escreve. */
export function nbsFormatada(d: string): string {
  return /^\d{9}$/.test(d) ? `${d[0]}.${d.slice(1, 5)}.${d.slice(5, 7)}.${d.slice(7)}` : d;
}

/** Soma dos percentuais digitados (os ilegíveis valem zero). */
export function somaDosDepartamentos(linhas: LinhaDeDepartamento[]): number {
  return Math.round(linhas.reduce((s, l) => s + (aliquotaDoCampo(l.percentual) || 0), 0) * 10000) / 10000;
}

function validarDepartamentos(linhas: LinhaDeDepartamento[] | undefined): { ok: true; departamentos: OpcoesDaNfse["departamentos"] } | { ok: false; erro: string } {
  const lista = (linhas ?? []).filter((l) => (l.codigo ?? "").trim() || (l.percentual ?? "").trim());
  if (lista.length === 0) return { ok: true, departamentos: null };
  if (lista.length > MAXIMO_DE_DEPARTAMENTOS) return { ok: false, erro: `Departamentos: até ${MAXIMO_DE_DEPARTAMENTOS} linhas.` };
  const vistos = new Set<string>();
  const saida: { codigo: string; percentual: number }[] = [];
  for (const [i, l] of lista.entries()) {
    const codigoDep = (l.codigo ?? "").trim();
    if (!codigoDep) return { ok: false, erro: `Escolha o departamento da linha ${i + 1} do rateio.` };
    if (!CODIGO_DO_DEPARTAMENTO.test(codigoDep)) return { ok: false, erro: "Departamento inválido: escolha na lista do Omie." };
    if (vistos.has(codigoDep)) return { ok: false, erro: "O mesmo departamento aparece duas vezes no rateio." };
    vistos.add(codigoDep);
    const p = aliquotaDoCampo(l.percentual ?? "");
    if (p === null || Number.isNaN(p) || p <= 0) return { ok: false, erro: `Percentual da linha ${i + 1} do rateio inválido: de 0,01 a 100.` };
    saida.push({ codigo: codigoDep, percentual: p });
  }
  const soma = somaDosDepartamentos(lista);
  if (Math.abs(soma - 100) > 0.001) {
    return { ok: false, erro: `Os percentuais do rateio por departamento somam ${aliquotaParaCampo(soma)}%: precisam fechar 100%.` };
  }
  return { ok: true, departamentos: saida };
}

/** Uma alíquota opcional do grupo: vazio é nulo; ilegível volta o erro com o rótulo. */
function aliquotaOpcional(rotulo: string, t: string | undefined): { ok: true; n: number | null } | { ok: false; erro: string } {
  const n = aliquotaDoCampo(t ?? "");
  if (Number.isNaN(n)) return { ok: false, erro: `${rotulo} inválida: um percentual de 0 a 100 (ex.: 0,90).` };
  return { ok: true, n };
}

function validarReforma(c: CamposDasOpcoes): { ok: true; reforma: OpcoesDaNfse["reforma"] } | { ok: false; erro: string } {
  if (!c.reformaInformada) return { ok: true, reforma: null };
  const r = { ...reformaVazia(), ...(c.reforma ?? {}) };
  const nbs = nbsDoCampo(r.nbs ?? "");
  if (nbs === null) return { ok: false, erro: "NBS inválida: 9 dígitos, como na tabela da NBS (ex.: 1.0101.11.00)." };
  const cst = (r.cst ?? "").trim();
  if (cst && !/^\d{3}$/.test(cst)) return { ok: false, erro: "CST do IBS/CBS inválida: 3 dígitos (ex.: 000)." };
  const classTrib = (r.classTrib ?? "").trim();
  if (classTrib && !/^\d{6}$/.test(classTrib)) return { ok: false, erro: "cClassTrib inválido: 6 dígitos (ex.: 000001)." };
  const indOperacao = (r.indOperacao ?? "").trim();
  if (indOperacao && !/^\d{6}$/.test(indOperacao)) return { ok: false, erro: "Indicador de operação inválido: 6 dígitos." };
  const campos = [
    ["aliqIbsUf", "Alíquota do IBS estadual"],
    ["aliqIbsMun", "Alíquota do IBS municipal"],
    ["aliqCbs", "Alíquota da CBS"],
    ["reducaoIbsUf", "Redução do IBS estadual"],
    ["reducaoIbsMun", "Redução do IBS municipal"],
    ["reducaoCbs", "Redução da CBS"],
  ] as const;
  const numeros = {} as Record<(typeof campos)[number][0], number | null>;
  for (const [chave, rotulo] of campos) {
    const a = aliquotaOpcional(rotulo, r[chave]);
    if (!a.ok) return a;
    numeros[chave] = a.n;
  }
  const reforma = { nbs: nbs || null, cst: cst || null, classTrib: classTrib || null, indOperacao: indOperacao || null, ...numeros };
  return { ok: true, reforma: Object.values(reforma).some((v) => v !== null) ? reforma : null };
}

function validarTributos(c: CamposDasOpcoes): { ok: true; tributos: OpcoesDaNfse["tributos"] } | { ok: false; erro: string } {
  if (!c.tributosInformados) return { ok: true, tributos: null };
  const t = { ...tributosVazios(), ...(c.tributos ?? {}) };
  const federal = aliquotaOpcional("Alíquota federal aproximada", t.federal);
  if (!federal.ok) return federal;
  const estadual = aliquotaOpcional("Alíquota estadual aproximada", t.estadual);
  if (!estadual.ok) return estadual;
  const municipal = aliquotaOpcional("Alíquota municipal aproximada", t.municipal);
  if (!municipal.ok) return municipal;
  if (federal.n === null && estadual.n === null && municipal.n === null) return { ok: true, tributos: null };
  return { ok: true, tributos: { federal: federal.n, estadual: estadual.n, municipal: municipal.n } };
}
const MAXIMO_DOS_EMAILS = 500;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Os endereços do campo "Enviar para", separados por vírgula, ponto e vírgula ou espaço. */
export function enderecosDoCampo(t: string): string[] {
  return t.split(/[\s,;]+/).filter(Boolean);
}

function limite(rotulo: string, valor: string, max: number): string | null {
  return valor.length > max ? `${rotulo}: até ${max} caracteres.` : null;
}

/**
 * Confere os grupos. Volta `opcoes: null` quando nada foi informado — o
 * pedido sai como saía antes do MEL-999.
 */
export function validarOpcoes(c: CamposDasOpcoes | null | undefined): { ok: true; opcoes: OpcoesDaNfse | null } | { ok: false; erro: string } {
  if (!c) return { ok: true, opcoes: null };

  let retencoes: OpcoesDaNfse["retencoes"] = null;
  if (c.retencoesInformadas) {
    const r = {} as NonNullable<OpcoesDaNfse["retencoes"]>;
    for (const imposto of IMPOSTOS_RETIDOS) {
      const campo = c.retencoes?.[imposto] ?? { retem: false, aliquota: "" };
      const aliquota = aliquotaDoCampo(campo.aliquota ?? "");
      if (Number.isNaN(aliquota)) return { ok: false, erro: `Alíquota de ${imposto} inválida: um percentual de 0 a 100 (ex.: 1,50).` };
      if (campo.retem === true && aliquota === null) return { ok: false, erro: `Informe a alíquota do ${imposto} retido.` };
      r[imposto] = { retem: campo.retem === true, aliquota };
    }
    retencoes = r;
  }

  const condicao = (c.condicaoPagamento ?? "").trim();
  if (condicao && !/^[0-9A-Za-z]{1,3}$/.test(condicao)) return { ok: false, erro: "Condição de pagamento inválida: escolha na lista do Omie." };
  if (condicao === CONDICAO_CUSTOMIZADA) return { ok: false, erro: "A condição de parcelas customizadas (999) ainda não sai pelo Connect: emita pela tela do Omie." };
  const contaTexto = (c.contaCorrente ?? "").trim();
  const conta = contaTexto ? codigo(contaTexto) : null;
  if (contaTexto && !conta) return { ok: false, erro: "Conta corrente inválida: escolha na lista do Omie." };

  const dadosAdicionais = (c.dadosAdicionais ?? "").trim();
  const numeroPedido = (c.numeroPedido ?? "").trim();
  const numeroContrato = (c.numeroContrato ?? "").trim();
  const cidadePrestacao = (c.cidadePrestacao ?? "").trim();
  const cidadeIncidencia = (c.cidadeIncidencia ?? "").trim();
  const erroDeTamanho =
    limite("Dados adicionais da nota", dadosAdicionais, MAXIMO_DOS_DADOS_ADICIONAIS) ??
    limite("Nº do pedido do cliente", numeroPedido, 30) ??
    limite("Nº do contrato", numeroContrato, 20) ??
    limite("Cidade da prestação", cidadePrestacao, 40) ??
    limite("Cidade de incidência do ISS", cidadeIncidencia, 40);
  if (erroDeTamanho) return { ok: false, erro: erroDeTamanho };

  let email: OpcoesDaNfse["email"] = null;
  if (c.emailInformado) {
    const para = (c.emailPara ?? "").trim();
    if (para.length > MAXIMO_DOS_EMAILS) return { ok: false, erro: `Enviar para: até ${MAXIMO_DOS_EMAILS} caracteres.` };
    const invalido = enderecosDoCampo(para).find((e) => !EMAIL.test(e));
    if (invalido) return { ok: false, erro: `E-mail inválido em "Enviar para": ${invalido.slice(0, 80)}` };
    const cobranca = c.emailCobranca === "boleto" || c.emailCobranca === "pix" ? c.emailCobranca : null;
    email = { para: para || null, link: c.emailLink === true, cobranca };
  }

  // Projeto, departamentos, reforma tributária e tributos aproximados (MEL-1292).
  const projetoTexto = (c.projeto ?? "").trim();
  const projeto = projetoTexto ? codigo(projetoTexto) : null;
  if (projetoTexto && !projeto) return { ok: false, erro: "Projeto inválido: escolha na lista do Omie." };
  const departamentos = validarDepartamentos(c.departamentos);
  if (!departamentos.ok) return departamentos;
  const reforma = validarReforma(c);
  if (!reforma.ok) return reforma;
  const tributos = validarTributos(c);
  if (!tributos.ok) return tributos;

  const opcoes: OpcoesDaNfse = {
    retencoes,
    condicaoPagamento: condicao || null,
    contaCorrente: conta,
    dadosAdicionais: dadosAdicionais || null,
    numeroPedido: numeroPedido || null,
    numeroContrato: numeroContrato || null,
    cidadePrestacao: cidadePrestacao || null,
    cidadeIncidencia: cidadeIncidencia || null,
    email,
    projeto,
    departamentos: departamentos.departamentos,
    reforma: reforma.reforma,
    tributos: tributos.tributos,
  };
  const algumaCoisa = Object.values(opcoes).some((v) => v !== null);
  return { ok: true, opcoes: algumaCoisa ? opcoes : null };
}

// ─── O envio ────────────────────────────────────────────────────────────────

const sn = (b: boolean) => (b ? "S" : "N");

/**
 * Os pedaços das opções no `param` do `IncluirOS`: o que entra no cabeçalho,
 * nas informações adicionais, no e-mail e no item. Quem monta o `param` é
 * `parametrosDoIncluirOS` (./emissao.ts), que junta estes aos de sempre.
 *
 * `parcelasDaCondicao` é o `nQtdeParc` da condição escolhida, da lista do
 * Omie; sem ele, o `nQtdeParc` fica de fora e o Omie usa o da condição.
 */
export function blocosDasOpcoes(
  o: OpcoesDaNfse,
  parcelasDaCondicao: number | null
): { cabecalho: Obj; informacoes: Obj; email: Obj | null; item: Obj; departamentos: Obj[] | null } {
  const cabecalho: Obj = {};
  if (o.condicaoPagamento) {
    cabecalho.cCodParc = o.condicaoPagamento;
    if (parcelasDaCondicao && parcelasDaCondicao > 0) cabecalho.nQtdeParc = parcelasDaCondicao;
  }

  const informacoes: Obj = {};
  if (o.contaCorrente) informacoes.nCodCC = Number(o.contaCorrente);
  if (o.numeroPedido) informacoes.cNumPedido = o.numeroPedido;
  if (o.numeroContrato) informacoes.cNumContrato = o.numeroContrato;
  if (o.dadosAdicionais) informacoes.cDadosAdicNF = o.dadosAdicionais;
  if (o.cidadePrestacao) informacoes.cCidPrestServ = o.cidadePrestacao;
  if (o.cidadeIncidencia) informacoes.DetalhesNfse = { cCidIncidencia: o.cidadeIncidencia };
  if (o.projeto) informacoes.nCodProj = Number(o.projeto);

  // O rateio vai só pelo percentual; o Omie distribui o valor (`nValorFixo` "N").
  const departamentos = o.departamentos?.length
    ? o.departamentos.map((d) => ({ cCodDepto: d.codigo, nPerc: d.percentual, nValorFixo: "N" }))
    : null;

  let email: Obj | null = null;
  if (o.email) {
    email = { cEnvLink: sn(o.email.link), cEnvBoleto: sn(o.email.cobranca === "boleto"), cEnvPix: sn(o.email.cobranca === "pix") };
    if (o.email.para) email.cEnviarPara = o.email.para;
  }

  const item: Obj = {};
  const impostos: Obj = {};
  if (o.retencoes) {
    const r = o.retencoes;
    item.cRetemISS = sn(r.ISS.retem);
    if (r.ISS.aliquota !== null) impostos.nAliqISS = r.ISS.aliquota;
    for (const imposto of ["IRRF", "PIS", "COFINS", "CSLL", "INSS"] as const) {
      impostos[`cRetem${imposto}`] = sn(r[imposto].retem);
      if (r[imposto].aliquota !== null) impostos[`nAliq${imposto}`] = r[imposto].aliquota;
    }
  }
  // A reforma tributária: só o que a pessoa informou; o resto, o cadastro do serviço.
  if (o.reforma) {
    const f = o.reforma;
    if (f.nbs) item.cNbs = f.nbs;
    const textos = [
      ["cCST", f.cst],
      ["cClassTrib", f.classTrib],
      ["cIndOPer", f.indOperacao],
    ] as const;
    for (const [tag, v] of textos) if (v) impostos[tag] = v;
    const numeros = [
      ["nAliqIbsUf", f.aliqIbsUf],
      ["nAliqIbsMun", f.aliqIbsMun],
      ["nAliqCbs", f.aliqCbs],
      ["nPercReducaoIbsUf", f.reducaoIbsUf],
      ["nPercReducaoIbsMun", f.reducaoIbsMun],
      ["nPercReducaoCbs", f.reducaoCbs],
    ] as const;
    for (const [tag, v] of numeros) if (v !== null) impostos[tag] = v;
  }
  // O valor aproximado dos tributos (Lei 12.741/2012): as alíquotas do IBPT.
  if (o.tributos) {
    if (o.tributos.federal !== null) impostos.nAliqFederalIBPT = o.tributos.federal;
    if (o.tributos.estadual !== null) impostos.nAliqEstadualIBPT = o.tributos.estadual;
    if (o.tributos.municipal !== null) impostos.nAliqMunicipalIBPT = o.tributos.municipal;
  }
  if (Object.keys(impostos).length > 0) item.impostos = impostos;
  return { cabecalho, informacoes, email, item, departamentos };
}

// ─── As listas do Omie para os grupos ───────────────────────────────────────

export type FormaDePagamento = { codigo: string; descricao: string; parcelas: number | null };
export type ContaCorrente = { codigo: string; descricao: string };
/**
 * Um cadastro do Omie já espelhado no Connect (MEL-1292): a categoria de
 * receita (`FinanceCategory.omieCode`), o projeto (`FinanceProject.omieCode`)
 * e o departamento (`CostCenter.omieCode`) da empresa. Lidos do banco, sem
 * chamar o Omie — chegam com a leitura das contas do Omie.
 */
export type CadastroEspelhado = { codigo: string; nome: string };

/** Uma página de `ListarFormasPagVendas`. A condição customizada ("999") fica de fora. */
export function formasDePagamentoDaPagina(corpo: unknown): { formas: FormaDePagamento[]; totalDePaginas: number } {
  const o = obj(corpo);
  const lista = Array.isArray(o.cadastros) ? o.cadastros : [];
  const formas: FormaDePagamento[] = [];
  for (const item of lista) {
    const f = obj(item);
    const cod = texto(f.cCodigo);
    if (!/^[0-9A-Za-z]{1,3}$/.test(cod) || cod === CONDICAO_CUSTOMIZADA) continue;
    const parcelas = numero(f.nQtdeParc);
    formas.push({ codigo: cod, descricao: (texto(f.cDescricao) || cod).slice(0, 60), parcelas: parcelas && parcelas > 0 ? Math.floor(parcelas) : null });
  }
  const total = Number(o.total_de_paginas);
  return { formas, totalDePaginas: Number.isFinite(total) && total > 0 ? Math.floor(total) : 1 };
}

/** Uma página de `ListarContasCorrentes`. Conta inativa não entra. */
export function contasCorrentesDaPagina(corpo: unknown): { contas: ContaCorrente[]; totalDePaginas: number } {
  const o = obj(corpo);
  const lista = Array.isArray(o.ListarContasCorrentes) ? o.ListarContasCorrentes : [];
  const contas: ContaCorrente[] = [];
  for (const item of lista) {
    const c = obj(item);
    const cod = codigo(c.nCodCC);
    if (!cod || ehSim(c.inativo)) continue;
    const descricao = texto(c.descricao) || [texto(c.codigo_banco) && `Banco ${texto(c.codigo_banco)}`, texto(c.numero_conta_corrente)].filter(Boolean).join(" · ");
    contas.push({ codigo: cod, descricao: (descricao || `Conta ${cod}`).slice(0, 120) });
  }
  const total = Number(o.total_de_paginas);
  return { contas, totalDePaginas: Number.isFinite(total) && total > 0 ? Math.floor(total) : 1 };
}

// ─── O preenchimento pela última OS do tomador ──────────────────────────────

/**
 * A OS mais recente não cancelada do tomador, numa página de `ListarOS`
 * (pedida com `filtrar_por_cliente`). Confere o cliente de novo: se o Omie
 * ignorar o filtro, a OS de outro tomador não pode virar sugestão.
 */
export function ultimaOSDoTomador(corpo: unknown, tomadorCodigo: string): Obj | null {
  const lista = Array.isArray(obj(corpo).osCadastro) ? (obj(corpo).osCadastro as unknown[]) : [];
  const doTomador = lista
    .map(obj)
    .filter((os) => codigo(umObjeto(os.Cabecalho).nCodCli) === tomadorCodigo && !ehSim(umObjeto(os.InfoCadastro).cCancelada))
    .map((os) => ({ os, cod: codigo(umObjeto(os.Cabecalho).nCodOS) ?? "" }))
    .sort((a, b) => b.cod.length - a.cod.length || (b.cod > a.cod ? 1 : b.cod < a.cod ? -1 : 0));
  return doTomador[0]?.os ?? null;
}

/** A listagem trouxe o item da OS? Sem ele, as retenções pedem o `ConsultarOS`. */
export function osTemItens(os: Obj): boolean {
  return Array.isArray(os.ServicosPrestados) ? os.ServicosPrestados.length > 0 : Boolean(os.ServicosPrestados && typeof os.ServicosPrestados === "object");
}

export type OpcoesDaUltimaOS = { numeroOS: string; campos: CamposDasOpcoes };

/**
 * O que a última OS do tomador sugere para a próxima: as retenções do primeiro
 * item, a condição de pagamento, a conta, o contrato, as cidades e o e-mail,
 * e (MEL-1292) o projeto e o rateio por departamento — a conta que usa
 * departamento põe em quase toda OS (96% na medição de 09/12/2026).
 * O nº do pedido e os dados adicionais não: mudam de nota para nota. A reforma
 * tributária e os tributos aproximados também não: vêm do cadastro do serviço,
 * e copiá-los da OS passaria por cima de uma mudança no cadastro.
 */
export function opcoesDaOS(bruta: unknown): OpcoesDaUltimaOS | null {
  const os = obj(bruta);
  const cab = umObjeto(os.Cabecalho);
  const numeroOS = texto(cab.cNumOS) || codigo(cab.nCodOS);
  if (!numeroOS) return null;
  const info = umObjeto(os.InformacoesAdicionais);
  const emailDaOS = umObjeto(os.Email);
  const item = umObjeto(os.ServicosPrestados);
  const impostos = umObjeto(item.impostos);
  const campos = opcoesVazias();

  if (Object.keys(item).length > 0) {
    campos.retencoesInformadas = true;
    const aliquota = (v: unknown) => {
      const n = numero(v);
      return n !== null && n >= 0 && n <= 100 ? aliquotaParaCampo(n) : "";
    };
    campos.retencoes.ISS = { retem: ehSim(item.cRetemISS), aliquota: aliquota(impostos.nAliqISS) };
    for (const imposto of ["IRRF", "PIS", "COFINS", "CSLL", "INSS"] as const) {
      campos.retencoes[imposto] = { retem: ehSim(impostos[`cRetem${imposto}`]), aliquota: aliquota(impostos[`nAliq${imposto}`]) };
    }
    // Retido sem alíquota não passa na validação: sem ela, o grupo fica no cadastro.
    if (IMPOSTOS_RETIDOS.some((i) => campos.retencoes[i].retem && !campos.retencoes[i].aliquota)) {
      campos.retencoesInformadas = false;
      campos.retencoes = retencoesVazias();
    }
  }

  const parc = texto(cab.cCodParc);
  if (/^[0-9A-Za-z]{1,3}$/.test(parc) && parc !== CONDICAO_CUSTOMIZADA) campos.condicaoPagamento = parc;
  campos.contaCorrente = codigo(info.nCodCC) ?? "";
  campos.numeroContrato = texto(info.cNumContrato).slice(0, 20);
  campos.cidadePrestacao = texto(info.cCidPrestServ).slice(0, 40);
  campos.cidadeIncidencia = texto(umObjeto(info.DetalhesNfse).cCidIncidencia).slice(0, 40);
  campos.projeto = codigo(info.nCodProj) ?? "";
  campos.departamentos = departamentosDaOS(os.Departamentos);

  const para = texto(emailDaOS.cEnviarPara).slice(0, MAXIMO_DOS_EMAILS);
  if (para || ehSim(emailDaOS.cEnvLink) || ehSim(emailDaOS.cEnvBoleto) || ehSim(emailDaOS.cEnvPix)) {
    campos.emailInformado = true;
    campos.emailPara = para;
    campos.emailLink = ehSim(emailDaOS.cEnvLink);
    campos.emailCobranca = ehSim(emailDaOS.cEnvBoleto) ? "boleto" : ehSim(emailDaOS.cEnvPix) ? "pix" : "";
  }
  return { numeroOS, campos };
}

/**
 * O rateio da OS como linhas da tela. Rateio que não fecha 100% (ou com
 * linha sem código ou sem percentual) não vira sugestão: não passaria na
 * validação, e a pessoa teria de desfazer.
 */
export function departamentosDaOS(v: unknown): LinhaDeDepartamento[] {
  const lista = (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []).map(obj);
  const linhas: LinhaDeDepartamento[] = [];
  for (const d of lista) {
    const cod = texto(d.cCodDepto).slice(0, 40);
    const p = numero(d.nPerc);
    if (!cod || p === null || p <= 0 || p > 100) return [];
    linhas.push({ codigo: cod, percentual: aliquotaParaCampo(p) });
  }
  if (linhas.length > MAXIMO_DE_DEPARTAMENTOS || Math.abs(somaDosDepartamentos(linhas) - 100) > 0.01) return [];
  return linhas;
}

// ─── Os resumos na linha de cada grupo e na prévia ──────────────────────────

/** "5,00" → "5%", "1,50" → "1,5%", "0,65" → "0,65%". */
const pct = (t: string) => `${t.trim().replace(/(,\d*?)0+$/, "$1").replace(/,$/, "")}%`;

/** "ISS 5% e IRRF 1,5% retidos", "nenhum imposto retido" ou "do cadastro do serviço". */
export function resumoDasRetencoes(c: CamposDasOpcoes): string {
  if (!c.retencoesInformadas) return "do cadastro do serviço";
  const retidos = IMPOSTOS_RETIDOS.filter((i) => c.retencoes[i].retem).map((i) => (c.retencoes[i].aliquota.trim() ? `${i} ${pct(c.retencoes[i].aliquota)}` : i));
  if (retidos.length === 0) return "nenhum imposto retido";
  const lista = retidos.length === 1 ? retidos[0] : `${retidos.slice(0, -1).join(", ")} e ${retidos[retidos.length - 1]}`;
  return `${lista} ${retidos.length === 1 ? "retido" : "retidos"}`;
}

export function resumoDoPagamento(c: CamposDasOpcoes, formas: FormaDePagamento[] | null, contas: ContaCorrente[] | null): string {
  const forma = c.condicaoPagamento ? (formas?.find((f) => f.codigo === c.condicaoPagamento)?.descricao ?? `condição ${c.condicaoPagamento}`) : null;
  const conta = c.contaCorrente ? (contas?.find((x) => x.codigo === c.contaCorrente)?.descricao ?? `conta ${c.contaCorrente}`) : null;
  return [forma, conta].filter(Boolean).join(" · ") || "o padrão do Omie";
}

/**
 * O resumo do grupo "Dados da nota". O nº do pedido saiu do grupo (MEL-1292):
 * ficou à vista, ao lado da categoria — 97% das OS de uma conta o têm.
 */
export function resumoDosDadosDaNota(c: CamposDasOpcoes): string {
  const partes = [
    c.numeroContrato.trim() && `contrato ${c.numeroContrato.trim()}`,
    (c.cidadePrestacao.trim() || c.cidadeIncidencia.trim()) && (c.cidadePrestacao.trim() || c.cidadeIncidencia.trim()),
    c.dadosAdicionais.trim() && "dados adicionais",
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "nada a mais";
}

export function resumoDoEmail(c: CamposDasOpcoes): string {
  if (!c.emailInformado) return "o padrão da conta do Omie";
  const n = enderecosDoCampo(c.emailPara).length;
  const quem = n === 0 ? "e-mail do cadastro" : n === 1 ? "1 destinatário" : `${n} destinatários`;
  const anexos = [c.emailLink && "link", c.emailCobranca].filter(Boolean);
  return anexos.length ? `${quem} · ${anexos.join(" e ")}` : quem;
}

/** O nome do cadastro espelhado pelo código; sem par, o código como veio. */
export function nomeDoCadastro(codigoDoOmie: string, lista: CadastroEspelhado[] | null | undefined): string {
  return lista?.find((x) => x.codigo === codigoDoOmie)?.nome ?? codigoDoOmie;
}

/** "Obra Centro · Operação 60% e Comercial 40%", "Comercial" (100%) ou "nenhum". */
export function resumoDoProjeto(c: CamposDasOpcoes, projetos: CadastroEspelhado[] | null, departamentos: CadastroEspelhado[] | null): string {
  const projeto = c.projeto.trim() ? nomeDoCadastro(c.projeto.trim(), projetos) : null;
  const linhas = c.departamentos.filter((l) => l.codigo.trim());
  const nomes = linhas.map((l) => {
    const nome = nomeDoCadastro(l.codigo.trim(), departamentos);
    return linhas.length === 1 ? nome : `${nome} ${pct(l.percentual || "0")}`;
  });
  const deps = nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  return [projeto, deps].filter(Boolean).join(" · ") || "nenhum";
}

/** "NBS 1.0101.11.00 · CST 000 · cClassTrib 000001" ou "do cadastro do serviço". */
export function resumoDaReforma(c: CamposDasOpcoes): string {
  if (!c.reformaInformada) return "do cadastro do serviço";
  const r = c.reforma;
  const nbs = nbsDoCampo(r.nbs);
  const partes = [
    r.nbs.trim() && `NBS ${nbs ? nbsFormatada(nbs) : r.nbs.trim()}`,
    r.cst.trim() && `CST ${r.cst.trim()}`,
    r.classTrib.trim() && `cClassTrib ${r.classTrib.trim()}`,
    (r.aliqIbsUf.trim() || r.aliqIbsMun.trim()) && "IBS",
    r.aliqCbs.trim() && "CBS",
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "nada informado";
}

/** A soma das alíquotas aproximadas informadas; `null` sem nenhuma legível. */
export function percentualDosTributos(c: CamposDasOpcoes): number | null {
  if (!c.tributosInformados) return null;
  const valores = [c.tributos.federal, c.tributos.estadual, c.tributos.municipal].map((t) => aliquotaDoCampo(t)).filter((n): n is number => n !== null && !Number.isNaN(n));
  return valores.length ? Math.round(valores.reduce((s, n) => s + n, 0) * 10000) / 10000 : null;
}

/** "13,45% (federal 9,5%, municipal 3,95%)" ou "o padrão do Omie". */
export function resumoDosTributos(c: CamposDasOpcoes): string {
  const total = percentualDosTributos(c);
  if (total === null) return c.tributosInformados ? "nada informado" : "o padrão do Omie";
  const partes = (
    [
      ["federal", c.tributos.federal],
      ["estadual", c.tributos.estadual],
      ["municipal", c.tributos.municipal],
    ] as const
  )
    .filter(([, t]) => t.trim() && !Number.isNaN(aliquotaDoCampo(t)))
    .map(([rotulo, t]) => `${rotulo} ${pct(t)}`);
  return `${pct(aliquotaParaCampo(total))} (${partes.join(", ")})`;
}

/**
 * O valor aproximado dos tributos (Lei 12.741/2012), estimado sobre a base da
 * nota (o valor do serviço menos o desconto): as alíquotas do IBPT somadas. É
 * a conta que a nota imprime; o Omie faz a dele ao faturar.
 */
export function tributosAproximados(c: CamposDasOpcoes, baseCentavos: number | null): { centavos: number; percentual: number } | null {
  const percentual = percentualDosTributos(c);
  if (percentual === null || baseCentavos === null || baseCentavos <= 0) return null;
  return { centavos: Math.round((baseCentavos * percentual) / 100), percentual };
}

/** O valor de cada imposto retido e o líquido, estimados — o Omie recalcula ao faturar. */
export function retencoesEstimadas(c: CamposDasOpcoes, valorCentavos: number | null): { itens: { imposto: ImpostoRetido; centavos: number }[]; liquidoCentavos: number } | null {
  if (!c.retencoesInformadas || valorCentavos === null || valorCentavos <= 0) return null;
  const itens = IMPOSTOS_RETIDOS.flatMap((imposto) => {
    const r = c.retencoes[imposto];
    const aliquota = aliquotaDoCampo(r.aliquota);
    if (!r.retem || aliquota === null || Number.isNaN(aliquota)) return [];
    return [{ imposto, centavos: Math.round((valorCentavos * aliquota) / 100) }];
  });
  if (itens.length === 0) return null;
  return { itens, liquidoCentavos: valorCentavos - itens.reduce((s, i) => s + i.centavos, 0) };
}
