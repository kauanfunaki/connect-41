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

/** Os campos dos quatro grupos como estão na tela. */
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
};

function retencoesVazias(): CamposDasOpcoes["retencoes"] {
  return Object.fromEntries(IMPOSTOS_RETIDOS.map((i) => [i, { retem: false, aliquota: "" }])) as CamposDasOpcoes["retencoes"];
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
};

export const MAXIMO_DOS_DADOS_ADICIONAIS = 2000;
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
): { cabecalho: Obj; informacoes: Obj; email: Obj | null; item: Obj } {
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

  let email: Obj | null = null;
  if (o.email) {
    email = { cEnvLink: sn(o.email.link), cEnvBoleto: sn(o.email.cobranca === "boleto"), cEnvPix: sn(o.email.cobranca === "pix") };
    if (o.email.para) email.cEnviarPara = o.email.para;
  }

  const item: Obj = {};
  if (o.retencoes) {
    const r = o.retencoes;
    item.cRetemISS = sn(r.ISS.retem);
    const impostos: Obj = {};
    if (r.ISS.aliquota !== null) impostos.nAliqISS = r.ISS.aliquota;
    for (const imposto of ["IRRF", "PIS", "COFINS", "CSLL", "INSS"] as const) {
      impostos[`cRetem${imposto}`] = sn(r[imposto].retem);
      if (r[imposto].aliquota !== null) impostos[`nAliq${imposto}`] = r[imposto].aliquota;
    }
    item.impostos = impostos;
  }
  return { cabecalho, informacoes, email, item };
}

// ─── As listas do Omie para os grupos ───────────────────────────────────────

export type FormaDePagamento = { codigo: string; descricao: string; parcelas: number | null };
export type ContaCorrente = { codigo: string; descricao: string };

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
 * item, a condição de pagamento, a conta, o contrato, as cidades e o e-mail.
 * O nº do pedido e os dados adicionais não: mudam de nota para nota.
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

  const para = texto(emailDaOS.cEnviarPara).slice(0, MAXIMO_DOS_EMAILS);
  if (para || ehSim(emailDaOS.cEnvLink) || ehSim(emailDaOS.cEnvBoleto) || ehSim(emailDaOS.cEnvPix)) {
    campos.emailInformado = true;
    campos.emailPara = para;
    campos.emailLink = ehSim(emailDaOS.cEnvLink);
    campos.emailCobranca = ehSim(emailDaOS.cEnvBoleto) ? "boleto" : ehSim(emailDaOS.cEnvPix) ? "pix" : "";
  }
  return { numeroOS, campos };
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

export function resumoDosDadosDaNota(c: CamposDasOpcoes): string {
  const partes = [
    c.numeroPedido.trim() && `pedido ${c.numeroPedido.trim()}`,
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
