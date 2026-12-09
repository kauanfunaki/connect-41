// O rascunho da Nova NFS-e (09/12/2026, MEL-1292, retorno do BPO no CHA-21):
// salvar o preenchimento da ordem de serviço e retomar depois para emitir.
//
// Puro, sem banco: o que o rascunho guarda, a leitura defensiva do que está
// gravado (o formulário muda de versão; um rascunho antigo abre com o que
// ainda serve) e a conferência antes de gravar. Quem grava é
// ./rascunhoDaNfseServidor.ts.
//
// ── Por que o rascunho é da empresa, e não da pessoa ────────────────────────
//
// Quem emite pela empresa vê os rascunhos dela e retoma qualquer um. No BPO a
// carteira é do setor: quem prepara a nota (o analista que recebeu o pedido do
// cliente) nem sempre é quem emite, e o rascunho de quem saiu de férias não
// pode sumir junto. A lista diz quem salvou por último e quando.
//
// O rascunho não é a nota: nada vai ao Omie ao salvar, e nada é conferido além
// do formato. A conferência que vale é a da emissão (`validarPedido`).

import { centavosDeTexto } from "@/lib/financeiro/manual";
import { MAXIMO_DA_DESCRICAO } from "./emissao";
import { CAMPOS_VAZIOS, type CamposDaNfse } from "./previaDaNfse";
import {
  IMPOSTOS_RETIDOS,
  MAXIMO_DE_DEPARTAMENTOS,
  MAXIMO_DOS_DADOS_ADICIONAIS,
  opcoesVazias,
  reformaVazia,
  tributosVazios,
  type CamposDasOpcoes,
} from "./opcoesDaNfse";

export const VERSAO_DO_RASCUNHO = 1;
/** Rascunhos por empresa: folga larga sobre o dia a dia, e o teto contra o acúmulo. */
export const MAXIMO_DE_RASCUNHOS = 100;
/** O conteúdo gravado não passa disto (a descrição e os dados adicionais somam 4 mil). */
const MAXIMO_DO_CONTEUDO = 32_000;

export type ConteudoDoRascunho = { versao: number; campos: CamposDaNfse; opcoes: CamposDasOpcoes };

/** O rascunho como a tela recebe: o formulário e quem salvou. */
export type RascunhoDaNfse = {
  id: string;
  campos: CamposDaNfse;
  opcoes: CamposDasOpcoes;
  tomadorNome: string | null;
  servicoDescricao: string | null;
  /** Centavos, para a coluna Valor; nulo quando o valor não estava preenchido. */
  valorCentavos: number | null;
  atualizadoEm: Date;
  atualizadoPor: string;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" && Number.isFinite(v) ? String(v).slice(0, max) : "");
const sim = (v: unknown): boolean => v === true;

/** Os campos principais, cada um no tamanho do campo da tela. */
function lerCampos(v: unknown): CamposDaNfse {
  const c = obj(v);
  return {
    ...CAMPOS_VAZIOS,
    tomador: texto(c.tomador, 20),
    servico: texto(c.servico, 20),
    valor: texto(c.valor, 30),
    descricao: texto(c.descricao, MAXIMO_DA_DESCRICAO),
    categoria: texto(c.categoria, 20),
    codigoMunicipal: texto(c.codigoMunicipal, 20),
    codigoLC116: texto(c.codigoLC116, 20),
    desconto: texto(c.desconto, 30),
  };
}

/** Os grupos, com o que não se reconhece descartado e o que falta no vazio. */
function lerOpcoes(v: unknown): CamposDasOpcoes {
  const o = obj(v);
  const vazias = opcoesVazias();
  const ret = obj(o.retencoes);
  const retencoes = { ...vazias.retencoes };
  for (const imposto of IMPOSTOS_RETIDOS) {
    const r = obj(ret[imposto]);
    retencoes[imposto] = { retem: sim(r.retem), aliquota: texto(r.aliquota, 10) };
  }
  const ref = obj(o.reforma);
  const reforma = reformaVazia();
  for (const k of Object.keys(reforma) as (keyof typeof reforma)[]) reforma[k] = texto(ref[k], 20);
  const trib = obj(o.tributos);
  const tributos = tributosVazios();
  for (const k of Object.keys(tributos) as (keyof typeof tributos)[]) tributos[k] = texto(trib[k], 10);
  const deps = Array.isArray(o.departamentos) ? o.departamentos : [];
  const cobranca = o.emailCobranca === "boleto" || o.emailCobranca === "pix" ? o.emailCobranca : "";
  return {
    ...vazias,
    retencoesInformadas: sim(o.retencoesInformadas),
    retencoes,
    condicaoPagamento: texto(o.condicaoPagamento, 3),
    contaCorrente: texto(o.contaCorrente, 20),
    dadosAdicionais: texto(o.dadosAdicionais, MAXIMO_DOS_DADOS_ADICIONAIS),
    numeroPedido: texto(o.numeroPedido, 30),
    numeroContrato: texto(o.numeroContrato, 20),
    cidadePrestacao: texto(o.cidadePrestacao, 40),
    cidadeIncidencia: texto(o.cidadeIncidencia, 40),
    emailInformado: sim(o.emailInformado),
    emailPara: texto(o.emailPara, 500),
    emailLink: sim(o.emailLink),
    emailCobranca: cobranca,
    projeto: texto(o.projeto, 20),
    departamentos: deps.slice(0, MAXIMO_DE_DEPARTAMENTOS).map((d) => ({ codigo: texto(obj(d).codigo, 40), percentual: texto(obj(d).percentual, 10) })),
    reformaInformada: sim(o.reformaInformada),
    reforma,
    tributosInformados: sim(o.tributosInformados),
    tributos,
  };
}

/** O conteúdo gravado, lido de forma defensiva: o que não se reconhece fica de fora. */
export function lerConteudoDoRascunho(bruto: unknown): ConteudoDoRascunho {
  const c = obj(bruto);
  return { versao: VERSAO_DO_RASCUNHO, campos: lerCampos(c.campos), opcoes: lerOpcoes(c.opcoes) };
}

/** O rascunho sem nada do que identifica a nota não se salva. */
export function rascunhoVazio(campos: CamposDaNfse): boolean {
  return !campos.tomador.trim() && !campos.servico.trim() && !campos.valor.trim() && !campos.descricao.trim();
}

export type RascunhoParaGravar = {
  conteudo: ConteudoDoRascunho;
  tomadorNome: string | null;
  servicoDescricao: string | null;
  valorCentavos: number | null;
};

/**
 * Confere o que vai ser gravado. O formato só — tomador e serviço podem nem
 * existir mais no Omie quando o rascunho for retomado; a emissão confere.
 */
export function validarRascunho(bruto: {
  campos: unknown;
  opcoes: unknown;
  tomadorNome?: unknown;
  servicoDescricao?: unknown;
}): { ok: true; rascunho: RascunhoParaGravar } | { ok: false; erro: string } {
  const conteudo = lerConteudoDoRascunho({ campos: bruto.campos, opcoes: bruto.opcoes });
  if (rascunhoVazio(conteudo.campos)) return { ok: false, erro: "Preencha pelo menos o tomador, o serviço, a descrição ou o valor para salvar o rascunho." };
  if (JSON.stringify(conteudo).length > MAXIMO_DO_CONTEUDO) return { ok: false, erro: "O rascunho passou do tamanho que o Connect guarda: encurte a descrição ou os dados adicionais." };
  const valor = centavosDeTexto(conteudo.campos.valor);
  const nome = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 180) : null);
  return {
    ok: true,
    rascunho: {
      conteudo,
      tomadorNome: conteudo.campos.tomador.trim() ? nome(bruto.tomadorNome) : null,
      servicoDescricao: conteudo.campos.servico.trim() ? nome(bruto.servicoDescricao) : null,
      valorCentavos: valor !== null && valor > 0 && valor <= 999_999_999_999 ? valor : null,
    },
  };
}
