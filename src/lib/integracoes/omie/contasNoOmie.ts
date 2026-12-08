// Contas a pagar e a receber gravando no Omie — as regras puras (08/12/2026,
// MEL-1150 fase 2, módulo 4). O caminho de cada gravação é o da base
// (`gravacaoServidor.ts`, `gravarNoOmie`); o fluxo de cada ação, em
// `contasNoOmieFluxo.ts`; o banco do Connect, em `contasNoOmieServidor.ts`.
//
// Decisão do Kauan (08/12/2026): o Connect grava no Omie. Para empresa ainda
// lida do Omie, o BPO inclui a conta, muda vencimento, valor, categoria,
// departamento e projeto, dá baixa e desfaz a baixa pelo Connect — e o Omie
// continua a fonte: o Connect grava pela API e relê o título.
//
// ─── Os métodos (developer.omie.com.br, lidos em 08/12/2026) ────────────────
//
// `financas/contapagar` e `financas/contareceber`, com os mesmos campos:
//   IncluirContaPagar / IncluirContaReceber (`conta_pagar_cadastro` /
//     `conta_receber_cadastro`): codigo_lancamento_integracao,
//     codigo_cliente_fornecedor, data_vencimento, valor_documento,
//     codigo_categoria, data_previsao, id_conta_corrente, numero_documento,
//     data_emissao, observacao, codigo_projeto, numero_parcela e
//     `distribuicao` [{ cCodDep, nValDep, nPerDep }] (o rateio por
//     departamento). Resposta: codigo_lancamento_omie,
//     codigo_lancamento_integracao, codigo_status, descricao_status.
//   AlterarContaPagar / AlterarContaReceber: o mesmo cadastro, pela chave
//     (codigo_lancamento_omie); a mesma resposta.
//   LancarPagamento / LancarRecebimento: codigo_lancamento,
//     codigo_baixa_integracao (até 20 caracteres — o "C41" e 17 cabem),
//     codigo_conta_corrente, valor, juros, multa, desconto, data, observacao.
//     Resposta: codigo_lancamento, codigo_baixa, codigo_baixa_integracao,
//     liquidado, valor_baixado, codigo_status, descricao_status.
//   CancelarPagamento / CancelarRecebimento: codigo_baixa. Resposta:
//     codigo_baixa, codigo_status, descricao_status.
//   ConsultarContaPagar / ConsultarContaReceber: codigo_lancamento_omie ou
//     codigo_lancamento_integracao; responde o cadastro inteiro, com
//     status_titulo (CANCELADO, PAGO, RECEBIDO, "PAGTO PARCIAL", "VENCE HOJE",
//     "A VENCER", ATRASADO, "EM ABERTO") e `info` (dAlt, hAlt).
//
// **Nada disto foi visto numa resposta real ainda** — só na documentação. O
// Omie simulado do localhost (`simuladoDasContas.ts`) responde neste formato;
// a leitura é tolerante (campo com outro nome vira "não sei", não erro). Não
// visto: se o Omie recusa o mesmo `codigo_baixa_integracao` duas vezes (a
// documentação não diz; o Connect não depende disso — ver a baixa em dobro em
// `contasNoOmieFluxo.ts`), o formato do `numero_parcela`, e se o `nCodBaixa`
// do ListarMovimentos é o `codigo_baixa` do LancarPagamento.
//
// Puro e sem `node:` — a tela importa os tipos e a prévia.

import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { repartir } from "@/lib/financeiro/rateio";
import { montarPrevia, type PreviaDaGravacao } from "./gravacao";
import type { TituloDoOmie } from "./financeiro";

export type LadoDaConta = "PAGAR" | "RECEBER";

/** O serviço do Omie e o módulo do Connect de cada lado. */
export const SERVICO_DAS_CONTAS = {
  PAGAR: {
    modulo: "financas/contapagar",
    moduloDoConnect: "bpo_contas_pagar",
    incluir: "IncluirContaPagar",
    alterar: "AlterarContaPagar",
    consultar: "ConsultarContaPagar",
    baixar: "LancarPagamento",
    desfazer: "CancelarPagamento",
    acao: "conta_pagar",
    nome: "conta a pagar",
    contraparte: "Fornecedor",
    baixa: "pagamento",
    pago: "Pago",
  },
  RECEBER: {
    modulo: "financas/contareceber",
    moduloDoConnect: "bpo_contas_receber",
    incluir: "IncluirContaReceber",
    alterar: "AlterarContaReceber",
    consultar: "ConsultarContaReceber",
    baixar: "LancarRecebimento",
    desfazer: "CancelarRecebimento",
    acao: "conta_receber",
    nome: "conta a receber",
    contraparte: "Cliente",
    baixa: "recebimento",
    pago: "Recebido",
  },
} as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

/** "2026-12-10" → "10/12/2026", como o Omie recebe as datas. */
export function dataDoOmie(chave: string): string {
  const [ano, mes, dia] = chave.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "10/12/2026" → "2026-12-10"; o que não é data do Omie vira nulo. */
export function chaveDaDataDoOmie(v: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Centavos → reais, como número (o Omie recebe `valor_documento: 1234.56`). */
export const reaisDoOmie = (centavos: number) => Math.round(centavos) / 100;

/** O código do Omie que vai como inteiro (`codigo_projeto`, `id_conta_corrente`); texto que não é número vai como veio. */
const inteiroOuTexto = (codigo: string) => (/^\d+$/.test(codigo) ? Number(codigo) : codigo);

// ─── O rateio por departamento ──────────────────────────────────────────────

/** Um departamento do Omie e a parte dele no título, em centavos. */
export type ParteDoDepartamento = { codigo: string; centavos: number };

/**
 * A `distribuicao` do título: cada departamento com o valor e o percentual. Os
 * percentuais vão com duas casas e somam 100 (o que sobra fica no maior). Sem
 * departamento, lista vazia — o campo não vai.
 */
export function distribuicaoDoOmie(partes: readonly ParteDoDepartamento[], valorCentavos: number): { cCodDep: string; nValDep: number; nPerDep: number }[] {
  const validas = partes.filter((p) => p.codigo && p.centavos > 0);
  if (validas.length === 0 || valorCentavos <= 0) return [];
  // Percentual em centésimos de ponto (10000 = 100%), repartido pelo maior resto.
  const basis = repartir(10000, validas.map((p) => p.centavos));
  return validas.map((p, i) => ({ cCodDep: p.codigo, nValDep: reaisDoOmie(p.centavos), nPerDep: basis[i]! / 100 }));
}

/** As partes do rateio somam o valor do título? Sem partes, sim. */
export function rateioFecha(partes: readonly ParteDoDepartamento[], valorCentavos: number): boolean {
  return partes.length === 0 || partes.reduce((s, p) => s + p.centavos, 0) === valorCentavos;
}

// ─── Incluir ────────────────────────────────────────────────────────────────

export type InclusaoNoOmie = {
  lado: LadoDaConta;
  /** O código de integração da prévia (um por parcela). */
  codigoDeIntegracao: string;
  /** O código do cliente ou fornecedor no Omie — achado pelo CNPJ/CPF na hora de gravar. */
  fornecedorCodigo: number | string | null;
  vencimentoKey: string;
  valorCentavos: number;
  categoriaCodigo: string;
  departamentos: ParteDoDepartamento[];
  projetoCodigo: string | null;
  emissaoKey?: string | null;
  previsaoKey?: string | null;
  contaCorrente?: string | null;
  numeroDocumento?: string | null;
  observacao?: string | null;
  parcela?: { numero: number; total: number } | null;
};

/** "001/003" — o formato da parcela no Omie (pela documentação; não visto numa resposta real). */
export const numeroDaParcela = (n: number, total: number) => `${String(n).padStart(3, "0")}/${String(total).padStart(3, "0")}`;

export function paramDaInclusao(i: InclusaoNoOmie): Record<string, unknown> {
  const distribuicao = distribuicaoDoOmie(i.departamentos, i.valorCentavos);
  return {
    codigo_lancamento_integracao: i.codigoDeIntegracao,
    codigo_cliente_fornecedor: i.fornecedorCodigo === null ? null : inteiroOuTexto(String(i.fornecedorCodigo)),
    data_vencimento: dataDoOmie(i.vencimentoKey),
    valor_documento: reaisDoOmie(i.valorCentavos),
    codigo_categoria: i.categoriaCodigo,
    ...(i.previsaoKey ? { data_previsao: dataDoOmie(i.previsaoKey) } : {}),
    ...(i.emissaoKey ? { data_emissao: dataDoOmie(i.emissaoKey) } : {}),
    ...(i.contaCorrente ? { id_conta_corrente: inteiroOuTexto(i.contaCorrente) } : {}),
    ...(i.numeroDocumento ? { numero_documento: i.numeroDocumento.slice(0, 20) } : {}),
    ...(i.observacao ? { observacao: i.observacao } : {}),
    ...(i.projetoCodigo ? { codigo_projeto: inteiroOuTexto(i.projetoCodigo) } : {}),
    ...(distribuicao.length > 0 ? { distribuicao } : {}),
    ...(i.parcela && i.parcela.total > 1 ? { numero_parcela: numeroDaParcela(i.parcela.numero, i.parcela.total) } : {}),
  };
}

/**
 * As parcelas de uma inclusão: o valor dividido em partes iguais (o centavo que
 * sobra vai para as primeiras) e o vencimento mês a mês a partir do primeiro,
 * no mesmo dia — o 31 vira o último dia do mês que não o tem.
 */
export function parcelasDaInclusao(valorCentavos: number, primeiroVencimentoKey: string, quantas: number): { numero: number; vencimentoKey: string; centavos: number }[] {
  const n = Math.max(1, Math.min(60, Math.floor(quantas)));
  const valores = repartir(valorCentavos, Array.from({ length: n }, () => 1));
  const [ano, mes, dia] = primeiroVencimentoKey.split("-").map(Number) as [number, number, number];
  return valores.map((centavos, i) => {
    const alvo = new Date(Date.UTC(ano, mes - 1 + i, 1));
    const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    const d = Math.min(dia, ultimo);
    const vencimentoKey = `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return { numero: i + 1, vencimentoKey, centavos };
  });
}

/** O rateio de cada parcela, na proporção do rateio da conta inteira. */
export function departamentosDaParcela(departamentos: readonly ParteDoDepartamento[], totalCentavos: number, parcelaCentavos: number): ParteDoDepartamento[] {
  if (departamentos.length === 0 || totalCentavos <= 0) return [];
  const partes = repartir(parcelaCentavos, departamentos.map((d) => d.centavos));
  return departamentos.map((d, i) => ({ codigo: d.codigo, centavos: partes[i]! })).filter((d) => d.centavos > 0);
}

// ─── Editar ─────────────────────────────────────────────────────────────────

/** O que o "Editar no Omie" muda: vencimento, valor, categoria, departamento (rateio) e projeto. */
export type CamposNoOmie = {
  vencimentoKey: string;
  valorCentavos: number;
  categoriaCodigo: string | null;
  departamentos: ParteDoDepartamento[];
  projetoCodigo: string | null;
};

const mesmosDepartamentos = (a: readonly ParteDoDepartamento[], b: readonly ParteDoDepartamento[]) =>
  a.length === b.length && a.every((x, i) => x.codigo === b[i]!.codigo && x.centavos === b[i]!.centavos);

/**
 * A alteração pela chave do Omie, só com o que muda: o que outra pessoa mudou
 * no Omie num campo que o Connect não mexe fica como está. A distribuição vai
 * de novo quando muda ou quando o valor muda (o valor de cada departamento é
 * parte do valor do título). Sem mudança, `null`.
 */
export function paramDaAlteracao(codigoOmie: string, antes: CamposNoOmie, depois: CamposNoOmie): Record<string, unknown> | null {
  const p: Record<string, unknown> = {};
  if (antes.vencimentoKey !== depois.vencimentoKey) p.data_vencimento = dataDoOmie(depois.vencimentoKey);
  if (antes.valorCentavos !== depois.valorCentavos) p.valor_documento = reaisDoOmie(depois.valorCentavos);
  if (depois.categoriaCodigo && antes.categoriaCodigo !== depois.categoriaCodigo) p.codigo_categoria = depois.categoriaCodigo;
  if (depois.projetoCodigo && antes.projetoCodigo !== depois.projetoCodigo) p.codigo_projeto = inteiroOuTexto(depois.projetoCodigo);
  const deptosMudaram = !mesmosDepartamentos(antes.departamentos, depois.departamentos);
  if (deptosMudaram || (p.valor_documento !== undefined && depois.departamentos.length > 0)) {
    p.distribuicao = distribuicaoDoOmie(depois.departamentos, depois.valorCentavos);
  }
  if (Object.keys(p).length === 0) return null;
  return { codigo_lancamento_omie: inteiroOuTexto(codigoOmie), ...p };
}

// ─── Baixar e desfazer ──────────────────────────────────────────────────────

export type BaixaNoOmie = {
  codigoOmie: string;
  /** O código da baixa do Connect (`codigoDaBaixa`): o mesmo pedido manda o mesmo. */
  codigoDeIntegracao: string;
  /** O `nCodCC` da conta corrente no Omie (a conta bancária do Connect ligada a ela). */
  contaCorrente: string;
  dataKey: string;
  valorCentavos: number;
  jurosCentavos: number;
  multaCentavos: number;
  descontoCentavos: number;
  observacao: string | null;
};

export function paramDaBaixa(b: BaixaNoOmie): Record<string, unknown> {
  return {
    codigo_lancamento: inteiroOuTexto(b.codigoOmie),
    codigo_baixa_integracao: b.codigoDeIntegracao,
    codigo_conta_corrente: inteiroOuTexto(b.contaCorrente),
    valor: reaisDoOmie(b.valorCentavos),
    juros: reaisDoOmie(b.jurosCentavos),
    multa: reaisDoOmie(b.multaCentavos),
    desconto: reaisDoOmie(b.descontoCentavos),
    data: dataDoOmie(b.dataKey),
    ...(b.observacao ? { observacao: b.observacao } : {}),
  };
}

export const paramDoDesfazer = (codigoDaBaixaNoOmie: string) => ({ codigo_baixa: inteiroOuTexto(codigoDaBaixaNoOmie) });

/** O código da baixa que o Omie devolveu no LancarPagamento/LancarRecebimento. */
export function codigoDaBaixaNaResposta(codigos: Readonly<Record<string, string>> | null | undefined): string | null {
  const c = codigos?.codigo_baixa?.trim();
  return c && c !== "0" ? c.slice(0, 20) : null;
}

// ─── O título relido (Consultar…) ───────────────────────────────────────────

export type SituacaoNoOmie = "ABERTO" | "PARCIAL" | "PAGO" | "CANCELADO";

export type TituloConsultado = {
  codigoOmie: string;
  codigoIntegracao: string | null;
  fornecedorCodigo: string | null;
  valorCentavos: number;
  vencimentoKey: string | null;
  previsaoKey: string | null;
  emissaoKey: string | null;
  categoriaCodigo: string | null;
  /** Nulo: sem projeto lá (zero, vazio ou o campo não veio). */
  projetoCodigo: string | null;
  departamentos: { codigo: string; percentual: number }[];
  contaCorrente: string | null;
  numeroDocumento: string | null;
  observacao: string | null;
  situacao: SituacaoNoOmie;
  /** "dd/mm/aaaa hh:mm:ss" da última alteração lá (`info.dAlt` e `info.hAlt`), quando vem. */
  alteradoEm: string | null;
};

/**
 * A resposta do Consultar… em campos do Connect. Tolerante: aceita o cadastro
 * solto ou dentro de `conta_pagar_cadastro`/`conta_receber_cadastro`. `null`
 * quando não há código do título — a resposta não é de um título.
 */
export function tituloDaConsulta(corpo: unknown): TituloConsultado | null {
  const raiz = obj(corpo);
  const c = obj(raiz.conta_pagar_cadastro ?? raiz.conta_receber_cadastro ?? raiz);
  const codigo = texto(c.codigo_lancamento_omie);
  if (!codigo || codigo === "0") return null;
  const status = texto(c.status_titulo).toUpperCase().replace(/[\s_]/g, "");
  const situacao: SituacaoNoOmie =
    status === "CANCELADO" ? "CANCELADO" : status === "PAGO" || status === "RECEBIDO" || status === "LIQUIDADO" ? "PAGO" : status === "PAGTOPARCIAL" ? "PARCIAL" : "ABERTO";
  const projeto = texto(c.codigo_projeto);
  const contaCorrente = texto(c.id_conta_corrente);
  const info = obj(c.info);
  const dAlt = texto(info.dAlt);
  const valor = numero(c.valor_documento) ?? 0;
  const departamentos = (Array.isArray(c.distribuicao) ? c.distribuicao : [])
    .map(obj)
    .map((d) => ({ codigo: texto(d.cCodDep), percentual: numero(d.nPerDep) ?? 0 }))
    .filter((d) => d.codigo && d.codigo !== "0");
  return {
    codigoOmie: codigo.slice(0, 20),
    codigoIntegracao: texto(c.codigo_lancamento_integracao) || null,
    fornecedorCodigo: texto(c.codigo_cliente_fornecedor) || null,
    valorCentavos: Math.round(valor * 100),
    vencimentoKey: chaveDaDataDoOmie(c.data_vencimento),
    previsaoKey: chaveDaDataDoOmie(c.data_previsao),
    emissaoKey: chaveDaDataDoOmie(c.data_emissao),
    categoriaCodigo: texto(c.codigo_categoria) || null,
    projetoCodigo: projeto && projeto !== "0" ? projeto.slice(0, 20) : null,
    departamentos,
    contaCorrente: contaCorrente && contaCorrente !== "0" ? contaCorrente.slice(0, 20) : null,
    numeroDocumento: texto(c.numero_documento).slice(0, 60) || null,
    observacao: texto(c.observacao).slice(0, 255) || null,
    situacao,
    alteradoEm: dAlt ? `${dAlt} ${texto(info.hAlt)}`.trim() : null,
  };
}

// ─── A foto do título e a conferência antes de gravar ───────────────────────
//
// A prévia é feita sobre o que o Connect sabe do título (o espelho da última
// leitura). Antes de gravar, a base relê o título no Omie (`conferirTitulo`,
// pelo ListarMovimentos do título — o Consultar fica para a releitura de
// depois: o Omie recusa a mesma consulta repetida em 60 segundos) e recusa se
// lá ele está diferente da foto: alguém mudou no Omie depois da última leitura.

export type FotoDoTitulo = {
  valorCentavos: number;
  vencimentoKey: string;
  /** O principal já baixado. */
  pagoCentavos: number;
  situacao: "ABERTO" | "PAGO" | "CANCELADO";
  categoriaId: string | null;
  projetoId: string | null;
  centroId: string | null;
  /** As linhas do rateio, em texto ("categoria|centro|projeto|centavos"), na ordem. */
  rateio: string[];
};

/**
 * A versão da foto, que a tela devolve ao confirmar: se a conta mudou no
 * Connect entre a prévia e o "Confirmar" (outra aba, outra pessoa, a leitura
 * das 6 horas), a versão não bate e a gravação é recusada antes do Omie.
 */
export function versaoDaFoto(f: FotoDoTitulo): string {
  return ["v1", f.valorCentavos, f.vencimentoKey, f.pagoCentavos, f.situacao, f.categoriaId ?? "", f.projetoId ?? "", f.centroId ?? "", f.rateio.join(";")].join("|");
}

const SITUACAO_NA_FRASE: Record<FotoDoTitulo["situacao"], string> = { ABERTO: "em aberto", PAGO: "quitado", CANCELADO: "cancelado" };

/**
 * O título no Omie ainda é o da foto? Confere o que a gravação pode estragar:
 * a situação, o quanto já foi pago, o valor e o vencimento. Devolve o motivo
 * da recusa, com o que mudou, ou `null`.
 */
export function mudancaNoOmie(foto: FotoDoTitulo, noOmie: Pick<TituloDoOmie, "situacao" | "pagoCentavos" | "valor" | "vencimento">): string | null {
  const diferencas: string[] = [];
  if (noOmie.situacao !== foto.situacao) {
    diferencas.push(`lá ele está ${SITUACAO_NA_FRASE[noOmie.situacao]}, e o Connect o tinha ${SITUACAO_NA_FRASE[foto.situacao]}`);
  } else if (noOmie.pagoCentavos !== foto.pagoCentavos) {
    diferencas.push(`lá já foram baixados ${formatarReaisDeCentavos(noOmie.pagoCentavos)}, e o Connect tinha ${formatarReaisDeCentavos(foto.pagoCentavos)}`);
  }
  const valor = Math.round(noOmie.valor * 100);
  if (valor !== foto.valorCentavos) diferencas.push(`o valor lá é ${formatarReaisDeCentavos(valor)}, e o Connect tinha ${formatarReaisDeCentavos(foto.valorCentavos)}`);
  const venc = dataBr(chaveDoInstante(noOmie.vencimento));
  if (chaveDoInstante(noOmie.vencimento) !== foto.vencimentoKey) diferencas.push(`o vencimento lá é ${venc}, e o Connect tinha ${dataBr(foto.vencimentoKey)}`);
  if (diferencas.length === 0) return null;
  return `O título mudou no Omie desde a última leitura: ${diferencas.join("; ")}. Nada foi gravado. Use "Ler agora" para trazer o que está lá e confira antes de tentar de novo.`;
}

/** A data de um instante do Omie (meio-dia de Brasília) em "AAAA-MM-DD". */
function chaveDoInstante(d: Date): string {
  const sp = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return sp.toISOString().slice(0, 10);
}

/** O título de uma página do ListarMovimentos, pelo código — o próprio, e não uma baixa dele. */
export function movimentoDoTitulo(itens: unknown[], codigoOmie: string): unknown | null {
  for (const item of itens) {
    const d = obj(obj(item).detalhes);
    if (texto(d.nCodTitulo).slice(0, 20) !== codigoOmie) continue;
    const baixa = texto(d.nCodBaixa);
    if (baixa && baixa !== "0") continue;
    return item;
  }
  return null;
}

// ─── A prévia de cada ação ──────────────────────────────────────────────────

const reais = (c: number) => formatarReaisDeCentavos(c);
export const dataBr = (chave: string) => chave.split("-").reverse().join("/");

/** O título em uma linha: "Fornecedor X · vence 10/12/2026 · R$ 100,00". */
export function linhaDoTitulo(p: { contraparte: string; vencimentoKey: string; valorCentavos: number; numeroNoOmie?: string | null }): string {
  return [p.contraparte, `vence ${dataBr(p.vencimentoKey)}`, reais(p.valorCentavos), p.numeroNoOmie ? `Omie nº ${p.numeroNoOmie}` : null].filter(Boolean).join(" · ");
}

/** O rateio de departamentos em texto: "Operação 60% · Comercial 40%". */
export function textoDosDepartamentos(partes: readonly { nome: string; centavos: number }[]): string | null {
  if (partes.length === 0) return null;
  if (partes.length === 1) return partes[0]!.nome;
  const pct = repartir(1000, partes.map((p) => p.centavos));
  return partes.map((p, i) => `${p.nome} ${formatarNumero(pct[i]! / 10, 1)}%`).join(" · ");
}

export type DadosDaInclusaoNaPrevia = {
  lado: LadoDaConta;
  codigoDeIntegracao: string;
  contraparte: string;
  vencimentoKey: string;
  valorCentavos: number;
  categoria: string;
  departamentos: string | null;
  projeto: string | null;
  emissaoKey: string | null;
  previsaoKey: string | null;
  contaCorrente: string | null;
  numeroDocumento: string | null;
  observacao: string | null;
  parcela: { numero: number; total: number } | null;
};

export function previaDaInclusao(d: DadosDaInclusaoNaPrevia): PreviaDaGravacao {
  const s = SERVICO_DAS_CONTAS[d.lado];
  const parcela = d.parcela && d.parcela.total > 1 ? `${d.parcela.numero}/${d.parcela.total}` : null;
  return montarPrevia({
    acao: `${s.acao}.incluir`,
    tipo: "incluir",
    titulo: parcela ? `Incluir a ${s.nome} no Omie — parcela ${parcela}` : `Incluir a ${s.nome} no Omie`,
    registro: linhaDoTitulo(d),
    antes: null,
    depois: {
      contraparte: d.contraparte,
      vencimento: dataBr(d.vencimentoKey),
      valor: reais(d.valorCentavos),
      categoria: d.categoria,
      departamento: d.departamentos,
      projeto: d.projeto,
      emissao: d.emissaoKey ? dataBr(d.emissaoKey) : null,
      previsao: d.previsaoKey ? dataBr(d.previsaoKey) : null,
      conta: d.contaCorrente,
      documento: d.numeroDocumento,
      parcela,
      observacao: d.observacao,
    },
    rotulos: {
      contraparte: s.contraparte,
      vencimento: "Vencimento",
      valor: "Valor",
      categoria: "Categoria",
      departamento: "Departamento",
      projeto: "Projeto",
      emissao: "Emissão",
      previsao: "Previsão",
      conta: "Conta corrente",
      documento: "Nº do documento",
      parcela: "Parcela",
      observacao: "Observação",
    },
    codigoDeIntegracao: d.codigoDeIntegracao,
  });
}

/** Os cinco campos do "Editar no Omie", em texto para a prévia. */
export type CamposNaPrevia = { vencimentoKey: string; valorCentavos: number; categoria: string | null; departamentos: string | null; projeto: string | null };

export function previaDaAlteracao(p: {
  lado: LadoDaConta;
  registro: string;
  antes: CamposNaPrevia;
  depois: CamposNaPrevia;
  avisos?: string[];
}): PreviaDaGravacao {
  const s = SERVICO_DAS_CONTAS[p.lado];
  const valores = (c: CamposNaPrevia) => ({
    vencimento: dataBr(c.vencimentoKey),
    valor: reais(c.valorCentavos),
    categoria: c.categoria,
    departamento: c.departamentos,
    projeto: c.projeto,
  });
  return montarPrevia({
    acao: `${s.acao}.alterar`,
    tipo: "alterar",
    titulo: `Alterar a ${s.nome} no Omie`,
    registro: p.registro,
    antes: valores(p.antes),
    depois: valores(p.depois),
    rotulos: { vencimento: "Vencimento", valor: "Valor", categoria: "Categoria", departamento: "Departamento", projeto: "Projeto" },
    // A alteração vai pela chave do Omie: não cria registro, não leva código.
    codigoDeIntegracao: "",
    avisos: p.avisos,
  });
}

export type BaixaNaPrevia = {
  dataKey: string;
  valorCentavos: number;
  jurosCentavos: number;
  multaCentavos: number;
  descontoCentavos: number;
  conta: string;
  observacao: string | null;
};

export function previaDaBaixa(p: {
  lado: LadoDaConta;
  codigoDeIntegracao: string;
  registro: string;
  valorDoTituloCentavos: number;
  pagoAntesCentavos: number;
  baixa: BaixaNaPrevia;
}): PreviaDaGravacao {
  const s = SERVICO_DAS_CONTAS[p.lado];
  const depois = p.pagoAntesCentavos + p.baixa.valorCentavos;
  const quita = depois >= p.valorDoTituloCentavos;
  const situacao = (pago: number) => (pago <= 0 ? "Em aberto" : pago >= p.valorDoTituloCentavos ? s.pago : `${s.pago} em parte`);
  const caixa = p.baixa.valorCentavos + p.baixa.jurosCentavos + p.baixa.multaCentavos - p.baixa.descontoCentavos;
  return montarPrevia({
    acao: `${s.acao}.baixar`,
    tipo: "baixar",
    titulo: p.lado === "PAGAR" ? "Lançar o pagamento no Omie" : "Lançar o recebimento no Omie",
    registro: p.registro,
    antes: { situacao: situacao(p.pagoAntesCentavos), pago: reais(p.pagoAntesCentavos), aberto: reais(Math.max(0, p.valorDoTituloCentavos - p.pagoAntesCentavos)) },
    depois: {
      situacao: situacao(depois),
      pago: reais(depois),
      aberto: reais(Math.max(0, p.valorDoTituloCentavos - depois)),
      data: dataBr(p.baixa.dataKey),
      conta: p.baixa.conta,
      juros: p.baixa.jurosCentavos ? reais(p.baixa.jurosCentavos) : null,
      multa: p.baixa.multaCentavos ? reais(p.baixa.multaCentavos) : null,
      desconto: p.baixa.descontoCentavos ? reais(p.baixa.descontoCentavos) : null,
      total: reais(caixa),
      observacao: p.baixa.observacao,
    },
    rotulos: {
      situacao: "Situação",
      pago: s.pago,
      aberto: "Em aberto",
      data: p.lado === "PAGAR" ? "Data do pagamento" : "Data do recebimento",
      conta: "Conta corrente",
      juros: "Juros",
      multa: "Multa",
      desconto: "Desconto",
      total: p.lado === "PAGAR" ? "Total pago" : "Total recebido",
      observacao: "Observação",
    },
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: quita ? [] : [`Baixa parcial: o título continua em aberto no Omie com ${reais(p.valorDoTituloCentavos - depois)}.`],
  });
}

export function previaDoDesfazer(p: {
  lado: LadoDaConta;
  registro: string;
  valorDoTituloCentavos: number;
  pagoAntesCentavos: number;
  baixa: { dataKey: string; principalCentavos: number; caixaCentavos: number; conta: string | null };
}): PreviaDaGravacao {
  const s = SERVICO_DAS_CONTAS[p.lado];
  const depois = Math.max(0, p.pagoAntesCentavos - p.baixa.principalCentavos);
  const situacao = (pago: number) => (pago <= 0 ? "Em aberto" : pago >= p.valorDoTituloCentavos ? s.pago : `${s.pago} em parte`);
  return montarPrevia({
    acao: `${s.acao}.desfazer_baixa`,
    tipo: "desfazer",
    titulo: p.lado === "PAGAR" ? "Cancelar o pagamento no Omie" : "Cancelar o recebimento no Omie",
    registro: p.registro,
    antes: {
      situacao: situacao(p.pagoAntesCentavos),
      pago: reais(p.pagoAntesCentavos),
      baixa: [`${reais(p.baixa.caixaCentavos)} em ${dataBr(p.baixa.dataKey)}`, p.baixa.conta].filter(Boolean).join(" · "),
    },
    depois: { situacao: situacao(depois), pago: reais(depois), baixa: null },
    rotulos: { situacao: "Situação", pago: s.pago, baixa: p.lado === "PAGAR" ? "O pagamento" : "O recebimento" },
    codigoDeIntegracao: "",
  });
}
