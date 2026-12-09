// Boletos e PIX das contas a receber pelo Omie — o fluxo de cada ação
// (08/12/2026, FUN-1263, módulo 6 do plano do BPO, MEL-1150, caminho A). As
// regras puras estão em ./boletosNoOmie.ts; a gravação, na base
// (./gravacaoServidor.ts); o banco do Connect entra por `DadosDosBoletos` (o
// de verdade em ./boletosNoOmieServidor.ts; nos testes, um de memória).
//
// Como as contas da fase 2: cada gravação tem a **prévia** (o que muda no
// Omie, sem gravar) e a **confirmação**, que refaz tudo com o que está no
// banco agora, confere a versão da prévia e passa pela base — porta,
// conferência do título no Omie, gravação, releitura e auditoria.
//
// ─── Nada de boleto em dobro ────────────────────────────────────────────────
//
// O GerarBoleto não leva código de integração (o boleto é do título). Três
// travas, de fora para dentro:
//   1. uma gravação por título de cada vez (`umaPorTitulo`, a mesma das
//      contas): a segunda aba espera a primeira terminar;
//   2. a versão da prévia leva o boleto: depois do primeiro, o espelho tem o
//      boleto, a versão não bate e a segunda é recusada — e o título com
//      boleto nem chega à prévia;
//   3. a conferência no Omie (`conferirTituloDoBoleto`): se o título já tem
//      boleto lá (gerado no Omie depois da última leitura), o Connect traz o
//      de lá e não gera outro.
// O PIX leva código de integração (`cCodIntPix`, o da prévia): repetir o mesmo
// pedido vira "já existia".

import type { AuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { saldoEmAberto } from "@/lib/financeiro/baixa/regras";
import { dataValida } from "@/lib/financeiro/periodo";
import { chamarOmie, type CredencialOmie } from "./cliente";
import {
  boletoDaResposta,
  boletoNaConsulta,
  boletoNoMovimento,
  cobrancaDaConta,
  destinatarios,
  linhaDigitavel,
  MODULO_DO_BOLETO,
  paramDaProrrogacao,
  paramDoCancelarPix,
  paramDoPix,
  paramDoTitulo,
  pixDaResposta,
  previaDaProrrogacao,
  previaDoCancelarBoleto,
  previaDoCancelarPix,
  previaDoGerarBoleto,
  previaDoGerarPix,
  recusaDaConta,
  SERVICO_DO_BOLETO,
  SERVICO_DO_PIX,
  VALIDADE_DO_LINK_MS,
  type BoletoDoOmie,
  type PixDoOmie,
  type SituacaoDoPix,
} from "./boletosNoOmie";
import { dataBr, linhaDoTitulo, mudancaNoOmie, movimentoDoTitulo, SERVICO_DAS_CONTAS, tituloDaConsulta, versaoDaFoto } from "./contasNoOmie";
import { conferirTitulo, fotoDoTitulo, umaPorTitulo, type DadosDasContasNoOmie, type GravacaoParaATela, type PreviaParaATela, type TituloNoConnect } from "./contasNoOmieFluxo";
import { contaDaEmpresa } from "./emissaoServidor";
import { chamarOmieNaFila, idDaConta } from "./fila";
import { mapearMovimento, paginaDeMovimentos } from "./financeiro";
import { codigoValido, ehRedundanteNoOmie, traduzirFalhaDoOmie, type PreviaDaGravacao } from "./gravacao";
import { acessoDoModulo, gravarNoOmie, novoCodigoDeIntegracao, type ChamadaAoOmie } from "./gravacaoServidor";
import { recusaDaGravacao, type NivelDaGravacao } from "./permissaoDeGravacao";
import { veioDoOmie } from "./virada";

// ─── O banco do Connect, por interface ──────────────────────────────────────

export type PixNoConnect = { id: string | null; codigoDeIntegracao: string | null; copiaCola: string | null; link: string | null; situacao: SituacaoDoPix };

export type BoletoNoConnect = {
  /** Nulo: o título só tem PIX. */
  situacao: "GERADO" | "CANCELADO" | null;
  origem: "CONNECT" | "OMIE";
  numero: string | null;
  numeroBancario: string | null;
  codigoBarras: string | null;
  linhaDigitavel: string | null;
  emissaoKey: string | null;
  vencimentoKey: string | null;
  link: string | null;
  linkAte: Date | null;
  remessaEm: Date | null;
  enviadoEm: Date | null;
  enviadoPara: string | null;
  pix: PixNoConnect | null;
};

export type TituloDoBoleto = TituloNoConnect & {
  /** A conta corrente do título (a prevista): é por ela que o Omie gera o boleto. */
  contaCorrente: { id: string; nome: string; omieAccountId: string | null } | null;
  sacado: { nome: string; email: string | null };
  numeroDocumento: string | null;
  boleto: BoletoNoConnect | null;
};

export type MudancaDoBoleto = {
  tenantId: string;
  companyId: string;
  entryId: string;
  omieTitleId: string;
  situacao: "GERADO" | "CANCELADO";
  origem: "CONNECT" | "OMIE";
  /** Os campos que o Omie respondeu; nulo deixa os de hoje. */
  boleto: BoletoDoOmie | null;
  /** O vencimento do boleto, quando muda (gerar e prorrogar). */
  vencimentoKey?: string | null;
  /** A prorrogação volta o boleto para "Esperando remessa". */
  limparRemessa?: boolean;
  /** Até quando o link do PDF vale. */
  linkAte: Date | null;
  userId: string | null;
};

export type DadosDosBoletos = {
  titulo(tenantId: string, entryId: string): Promise<TituloDoBoleto | null>;
  espelharTitulo: DadosDasContasNoOmie["espelharTitulo"];
  espelharBoleto(p: MudancaDoBoleto): Promise<void>;
  espelharPix(p: { tenantId: string; companyId: string; entryId: string; omieTitleId: string; pix: PixDoOmie; userId: string | null }): Promise<void>;
  registrarEnvio(p: { tenantId: string; entryId: string; para: string; userId: string | null }): Promise<void>;
  /** Marca a remessa dos boletos gerados e ainda sem marca; devolve os que marcou (com a empresa de cada). */
  marcarRemessa(p: { tenantId: string; entryIds: string[]; userId: string | null; agora: Date }): Promise<{ entryId: string; companyId: string }[]>;
  /** As empresas dos títulos (para a porta da marca de remessa). */
  empresasDosTitulos(tenantId: string, entryIds: string[]): Promise<string[]>;
};

export type EmailDoBoleto = {
  tenantId: string;
  para: string[];
  empresaNome: string;
  sacadoNome: string;
  valorCentavos: number;
  vencimentoKey: string;
  numeroDocumento: string | null;
  linhaDigitavel: string | null;
  linkDoBoleto: string | null;
  pixCopiaCola: string | null;
};

export type DependenciasDosBoletos = {
  dados: DadosDosBoletos;
  /** Hoje em São Paulo ("AAAA-MM-DD"). */
  hojeKey: string;
  agora?: () => Date;
  /** O envio do e-mail (o SMTP do escritório). */
  enviarEmail?: (e: EmailDoBoleto) => Promise<{ ok: true } | { ok: false; erro: string }>;
  /** Só para teste: o Omie de mentira. */
  fetch?: typeof fetch;
};

// ─── Peças comuns ───────────────────────────────────────────────────────────

const agora = (deps: DependenciasDosBoletos) => (deps.agora ?? (() => new Date()))();

function resultado(r: Awaited<ReturnType<typeof gravarNoOmie>>): GravacaoParaATela {
  return r.ok ? { ok: true, mensagem: r.mensagem, aviso: r.aviso } : { ok: false, erro: r.erro };
}

/** A porta antes da prévia: a mesma que a base confere ao gravar. */
async function porta(ctx: AuthContext, nivel: NivelDaGravacao, companyId: string): Promise<string | null> {
  if (!ctx.tenantId || !ctx.userId) return "Não autenticado.";
  const p = await acessoDoModulo(ctx, MODULO_DO_BOLETO);
  if (!p.acesso[nivel]) return recusaDaGravacao(nivel, p.ligado, p.nome);
  return recusaDoFoco(ctx, [companyId]);
}

type TituloQueVai = TituloDoBoleto & { omieTitleId: string };

/** O título que gera boleto pelo Omie, ou o motivo de não. */
function tituloQueVai(t: TituloDoBoleto | null, oQue: "boleto" | "pix" | "ler"): { ok: true; t: TituloQueVai } | { ok: false; erro: string } {
  if (!t) return { ok: false, erro: "Lançamento não encontrado." };
  if (t.kind !== "RECEBER") return { ok: false, erro: "Boleto e PIX são de conta a receber." };
  if (!veioDoOmie(t) || t.viradaEm || !t.omieTitleId) return { ok: false, erro: "Esta conta não é lida do Omie: o boleto pelo Omie é só das contas que vêm de lá." };
  if (oQue !== "ler") {
    if (t.status === "CANCELADO") return { ok: false, erro: "Conta cancelada não tem boleto nem PIX." };
    if (t.status === "PAGO") return { ok: false, erro: "Título já recebido: não há o que cobrar." };
  }
  return { ok: true, t: t as TituloQueVai };
}

/** A conta corrente do título, para o boleto. */
function contaDoBoleto(t: TituloDoBoleto): { ok: true; nome: string; omieAccountId: string } | { ok: false; erro: string } {
  if (!t.contaCorrente) {
    return {
      ok: false,
      erro: "Este título não tem conta corrente com cobrança. O Omie gera o boleto pela conta corrente do título: escolha no Omie a conta do banco que emite boleto e use \"Ler agora\".",
    };
  }
  if (!t.contaCorrente.omieAccountId) {
    return { ok: false, erro: `A conta ${t.contaCorrente.nome} do título não está ligada a uma conta corrente do Omie. Use "Ler agora" para ligar as contas.` };
  }
  return { ok: true, nome: t.contaCorrente.nome, omieAccountId: t.contaCorrente.omieAccountId };
}

/** A versão da prévia: a do título e a do boleto e do PIX dele. */
export function versaoDoBoleto(t: TituloDoBoleto): string {
  const b = t.boleto;
  return [versaoDaFoto(fotoDoTitulo(t)), "b1", b?.situacao ?? "", b?.numero ?? "", b?.vencimentoKey ?? "", b?.pix?.id ?? b?.pix?.codigoDeIntegracao ?? "", b?.pix?.situacao ?? ""].join("|");
}

const MUDOU = "Este título mudou desde a prévia (outra aba, outra pessoa ou a leitura do Omie). Nada foi gravado: abra a prévia de novo.";

const registro = (t: TituloDoBoleto & { omieTitleId: string }) =>
  linhaDoTitulo({ contraparte: t.contraparte, vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, numeroNoOmie: t.omieTitleId });

const consultarTitulo = (codigoOmie: string): ChamadaAoOmie => ({
  modulo: SERVICO_DAS_CONTAS.RECEBER.modulo,
  metodo: SERVICO_DAS_CONTAS.RECEBER.consultar,
  param: { codigo_lancamento_omie: Number(codigoOmie) },
});

const RELEITURA_ILEGIVEL = "O Omie respondeu a releitura num formato que o Connect não reconhece.";

/** A cobrança de cada conta corrente no Omie, guardada por 30 minutos (gerar o lote não repete a consulta). */
const cobrancas = new Map<string, { c: ReturnType<typeof cobrancaDaConta>; ate: number }>();

/** Só para teste. */
export function esquecerCobrancas(): void {
  cobrancas.clear();
}

/**
 * A conta corrente emite boleto no Omie? (`ConsultarContaCorrente`: `bol_sn`
 * e `cobr_sn`). Sem resposta, nulo: não trava — o GerarBoleto diz se não der.
 */
export async function cobrancaDaContaNoOmie(cred: CredencialOmie, nCodCC: string, f?: typeof fetch): Promise<ReturnType<typeof cobrancaDaConta> | null> {
  const chave = `${idDaConta(cred)}:${nCodCC}`;
  const ja = cobrancas.get(chave);
  if (ja && ja.ate > Date.now()) return ja.c;
  try {
    const corpo = await chamarOmie(cred, "geral/contacorrente", "ConsultarContaCorrente", { nCodCC: /^\d+$/.test(nCodCC) ? Number(nCodCC) : nCodCC }, { fetch: f });
    const c = cobrancaDaConta(corpo);
    cobrancas.set(chave, { c, ate: Date.now() + 30 * 60_000 });
    return c;
  } catch {
    return null;
  }
}

type Conferencia = { recusa: string } | { jaTem: { numero: string; codigoBarras: string | null } } | null;

/**
 * O título no Omie ainda é o da foto, e o boleto está como o Connect pensa?
 * Lê pelo ListarMovimentos do título (como a conferência das contas): o
 * `cNumBoleto` diz se há boleto lá. Sem o campo na resposta, não confere o
 * boleto (o Omie decide no GerarBoleto).
 */
export async function conferirTituloDoBoleto(
  cred: CredencialOmie,
  t: TituloQueVai,
  esperado: "sem_boleto" | "com_boleto",
  f?: typeof fetch
): Promise<Conferencia> {
  let corpo: unknown;
  try {
    corpo = await chamarOmie(cred, "financas/mf", "ListarMovimentos", { nPagina: 1, nRegPorPagina: 50, nCodTitulo: Number(t.omieTitleId), cExibirDepartamentos: "S" }, { fetch: f });
  } catch (err) {
    if (ehRedundanteNoOmie(err)) {
      return { recusa: "Este título acabou de ser consultado no Omie por outra gravação (o Omie pede um minuto entre duas consultas iguais). Nada foi gravado: tente de novo em um minuto." };
    }
    return { recusa: `Não deu para conferir o título no Omie antes de gravar, e nada foi gravado. ${traduzirFalhaDoOmie(err).mensagem}` };
  }
  const item = movimentoDoTitulo(paginaDeMovimentos(corpo).itens, t.omieTitleId);
  if (!item) return { recusa: "O título não foi encontrado no Omie — pode ter sido excluído lá. Nada foi gravado." };
  const m = mapearMovimento(item);
  if ("fora" in m) return { recusa: "O Omie devolveu o título num formato que o Connect não lê, e nada foi gravado. Confira no Omie." };
  const mudou = mudancaNoOmie(fotoDoTitulo(t), m);
  if (mudou) return { recusa: mudou };
  const b = boletoNoMovimento(item);
  if (!b.presente) return null;
  if (esperado === "sem_boleto" && b.numero) return { jaTem: { numero: b.numero, codigoBarras: b.codigoBarras } };
  if (esperado === "com_boleto" && !b.numero) {
    return { recusa: "O boleto deste título não está mais no Omie (foi cancelado lá?). Nada foi gravado: use \"Ler agora\" para trazer o que está lá." };
  }
  return null;
}

// ─── Gerar o boleto ─────────────────────────────────────────────────────────

async function montarGerar(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versaoDaPrevia: string | null) {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "boleto");
  if (!achado.ok) return achado;
  const t = achado.t;
  if (t.boleto?.situacao === "GERADO") {
    return { ok: false as const, erro: `Este título já tem boleto${t.boleto.numero ? ` (nº ${t.boleto.numero})` : ""}. Abra o PDF ou mande ao cliente; para outro, cancele este antes.` };
  }
  const conta = contaDoBoleto(t);
  if (!conta.ok) return conta;
  const saldo = saldoEmAberto(t.valorCentavos, t.baixadoCentavos);
  if (saldo <= 0) return { ok: false as const, erro: "Título sem saldo em aberto: não há o que cobrar." };
  const versao = versaoDoBoleto(t);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) return { ok: false as const, erro: MUDOU };
  const avisos: string[] = [];
  if (t.baixadoCentavos > 0) avisos.push("O título já tem parte recebida: o boleto sai do Omie pelo que ele calcula como em aberto.");
  if (t.vencimentoKey < deps.hojeKey) avisos.push(`O título venceu em ${dataBr(t.vencimentoKey)}. Prorrogue o boleto depois de gerar, se o cliente for pagar com outra data.`);
  const previa = previaDoGerarBoleto({ registro: registro(t), vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, saldoCentavos: saldo, conta: conta.nome, avisos });
  return { ok: true as const, t, conta, versao, previa };
}

/** A conta corrente emite boleto? Pela cobrança dela no Omie. */
async function recusaDaCobranca(deps: DependenciasDosBoletos, ctx: AuthContext, t: TituloQueVai, conta: { nome: string; omieAccountId: string }): Promise<string | null> {
  const c = await contaDaEmpresa(ctx.tenantId, t.companyId);
  if (!c.ok) return c.erro;
  const cob = await cobrancaDaContaNoOmie(c.conta.cred, conta.omieAccountId, deps.fetch);
  return cob ? recusaDaConta(conta.nome, cob) : null;
}

export async function prepararBoleto(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string): Promise<PreviaParaATela> {
  const m = await montarGerar(deps, ctx, entryId, null);
  if (!m.ok) return m;
  const recusa = (await porta(ctx, "gravar", m.t.companyId)) ?? (await recusaDaCobranca(deps, ctx, m.t, m.conta));
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

const JA_TINHA = "O título já tinha boleto no Omie.";

export async function gerarBoleto(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(entryId, async () => {
    const m = await montarGerar(deps, ctx, entryId, versao);
    if (!m.ok) return m;
    const t = m.t;
    const da: { boleto: BoletoDoOmie | null; jaTinha: { numero: string; codigoBarras: string | null } | null } = { boleto: null, jaTinha: null };
    const espelhar = (boleto: BoletoDoOmie | null, origem: "CONNECT" | "OMIE") =>
      deps.dados.espelharBoleto({
        tenantId: ctx.tenantId,
        companyId: t.companyId,
        entryId: t.id,
        omieTitleId: t.omieTitleId,
        situacao: "GERADO",
        origem,
        boleto,
        vencimentoKey: t.vencimentoKey,
        linkAte: boleto?.link ? new Date(agora(deps).getTime() + VALIDADE_DO_LINK_MS) : null,
        userId: ctx.userId || null,
      });
    const r = await gravarNoOmie({
      ctx,
      companyId: t.companyId,
      moduloDoConnect: MODULO_DO_BOLETO,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: t.id },
      gravacao: { modulo: SERVICO_DO_BOLETO.modulo, metodo: SERVICO_DO_BOLETO.gerar, param: paramDoTitulo(t.omieTitleId) },
      conferirAntes: async (cred) => {
        const cob = await cobrancaDaContaNoOmie(cred, m.conta.omieAccountId, deps.fetch);
        const recusa = cob ? recusaDaConta(m.conta.nome, cob) : null;
        if (recusa) return recusa;
        const c = await conferirTituloDoBoleto(cred, t, "sem_boleto", deps.fetch);
        if (c && "jaTem" in c) {
          da.jaTinha = c.jaTem;
          return JA_TINHA;
        }
        return c?.recusa ?? null;
      },
      aoGravar: (corpo) => {
        da.boleto = boletoDaResposta(corpo);
      },
      releitura: () => consultarTitulo(t.omieTitleId),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: t.companyId, kind: "RECEBER", entryId: t.id, consultado });
        const daConsulta = boletoNaConsulta(corpo);
        await espelhar(da.boleto ?? (daConsulta.numero ? { numero: daConsulta.numero, numeroBancario: daConsulta.numeroBancario, codigoBarras: null, linhaDigitavel: null, emissaoKey: daConsulta.emissaoKey, link: null } : null), "CONNECT");
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    // Gerado no Omie depois da última leitura: o Connect traz o de lá.
    if (!r.ok && da.jaTinha) {
      const j = da.jaTinha;
      await espelhar({ numero: j.numero, numeroBancario: null, codigoBarras: j.codigoBarras, linhaDigitavel: linhaDigitavel(j.codigoBarras), emissaoKey: null, link: null }, "OMIE");
      return { ok: true, mensagem: `O título já tinha boleto no Omie (nº ${j.numero}), gerado lá depois da última leitura. O Connect trouxe esse boleto; nada foi gerado de novo.`, aviso: null };
    }
    // Gerou, mas a releitura não respondeu: o boleto entra pela resposta do Omie.
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await espelhar(da.boleto, "CONNECT");
      } catch {
        // Fica para a próxima leitura — a base já devolve o aviso.
      }
    }
    return resultado(r);
  });
}

// ─── Em lote ────────────────────────────────────────────────────────────────

/** `numero`: o nº do documento (ou o do Omie), para distinguir títulos do mesmo cliente. */
export type FicouDeFora = { id: string; contraparte: string; numero?: string | null; motivo: string };

export type PreviaDoLoteDeBoletos = (Extract<PreviaParaATela, { ok: true }> & { fora: FicouDeFora[] }) | { ok: false; erro: string };

export type ResultadoDoLoteDeBoletos = { ok: true; gerados: number; recusados: FicouDeFora[] } | { ok: false; erro: string };

/**
 * A prévia do lote ("Gerar boleto das marcadas"): uma por título que pode ter
 * boleto; os outros (com boleto, sem conta corrente com cobrança, quitados…)
 * ficam de fora com o motivo, e o resto segue.
 */
export async function prepararLoteDeBoletos(deps: DependenciasDosBoletos, ctx: AuthContext, entryIds: string[]): Promise<PreviaDoLoteDeBoletos> {
  const previas: PreviaDaGravacao[] = [];
  const vao: { id: string; versao: string }[] = [];
  const fora: FicouDeFora[] = [];
  const empresas = new Set<string>();
  for (const id of entryIds) {
    const m = await montarGerar(deps, ctx, id, null);
    if (!m.ok) {
      const t = await deps.dados.titulo(ctx.tenantId, id);
      fora.push({ id, contraparte: t?.contraparte ?? "Conta", numero: t?.numeroDocumento ?? t?.omieTitleId ?? null, motivo: m.erro });
      continue;
    }
    const recusaDaPorta = await porta(ctx, "gravar", m.t.companyId);
    if (recusaDaPorta) return { ok: false, erro: recusaDaPorta };
    const recusa = await recusaDaCobranca(deps, ctx, m.t, m.conta);
    if (recusa) {
      fora.push({ id, contraparte: m.t.contraparte, numero: m.t.numeroDocumento ?? m.t.omieTitleId ?? null, motivo: recusa });
      continue;
    }
    previas.push(m.previa);
    vao.push({ id, versao: m.versao });
    empresas.add(m.t.empresaNome);
  }
  if (previas.length === 0) {
    return { ok: false, erro: fora.length === 1 ? `${fora[0]!.contraparte}: ${fora[0]!.motivo}` : "Nenhuma das contas marcadas pode ter boleto pelo Omie agora (veja o motivo de cada uma no título)." };
  }
  return { ok: true, empresa: [...empresas].join(", "), previas, versao: JSON.stringify(vao), codigos: [], fora };
}

/** O lote, título a título: o recusado vai para `recusados`, e os outros seguem. */
export async function gerarLoteDeBoletos(deps: DependenciasDosBoletos, ctx: AuthContext, versao: string): Promise<ResultadoDoLoteDeBoletos> {
  let vao: unknown;
  try {
    vao = JSON.parse(versao);
  } catch {
    vao = null;
  }
  if (!Array.isArray(vao) || vao.length === 0 || vao.length > 200) return { ok: false, erro: "A prévia do lote não veio junto. Abra a prévia de novo." };
  let gerados = 0;
  const recusados: FicouDeFora[] = [];
  for (const item of vao as { id?: unknown; versao?: unknown }[]) {
    const id = String(item?.id ?? "");
    const r = await gerarBoleto(deps, ctx, id, String(item?.versao ?? ""));
    if (r.ok) gerados++;
    else recusados.push({ id, contraparte: (await deps.dados.titulo(ctx.tenantId, id))?.contraparte ?? "Conta", motivo: r.erro });
  }
  return { ok: true, gerados, recusados };
}

// ─── Prorrogar ──────────────────────────────────────────────────────────────

function boletoGerado(t: TituloQueVai): { ok: true; b: BoletoNoConnect } | { ok: false; erro: string } {
  if (!t.boleto || t.boleto.situacao !== "GERADO") return { ok: false, erro: "Este título não tem boleto gerado." };
  return { ok: true, b: t.boleto };
}

async function montarProrrogacao(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, vencimento: string, versaoDaPrevia: string | null) {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "boleto");
  if (!achado.ok) return achado;
  const t = achado.t;
  const g = boletoGerado(t);
  if (!g.ok) return g;
  const novo = dataValida(vencimento);
  if (!novo) return { ok: false as const, erro: "Informe o novo vencimento." };
  if (novo < deps.hojeKey) return { ok: false as const, erro: "O novo vencimento não pode ser antes de hoje." };
  const antes = g.b.vencimentoKey ?? t.vencimentoKey;
  if (novo === antes) return { ok: false as const, erro: "O boleto já vence nesse dia." };
  const versao = versaoDoBoleto(t);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) return { ok: false as const, erro: MUDOU };
  const previa = previaDaProrrogacao({ registro: registro(t), numero: g.b.numero, antesKey: antes, depoisKey: novo });
  return { ok: true as const, t, b: g.b, novo, versao, previa };
}

export async function prepararProrrogacao(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, vencimento: string): Promise<PreviaParaATela> {
  const m = await montarProrrogacao(deps, ctx, entryId, vencimento, null);
  if (!m.ok) return m;
  const recusa = await porta(ctx, "gravar", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function prorrogarBoleto(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, vencimento: string, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(entryId, async () => {
    const m = await montarProrrogacao(deps, ctx, entryId, vencimento, versao);
    if (!m.ok) return m;
    const t = m.t;
    const da: { boleto: BoletoDoOmie | null } = { boleto: null };
    const espelhar = () =>
      deps.dados.espelharBoleto({
        tenantId: ctx.tenantId,
        companyId: t.companyId,
        entryId: t.id,
        omieTitleId: t.omieTitleId,
        situacao: "GERADO",
        origem: t.boleto?.origem ?? "CONNECT",
        boleto: da.boleto,
        vencimentoKey: m.novo,
        limparRemessa: true,
        linkAte: da.boleto?.link ? new Date(agora(deps).getTime() + VALIDADE_DO_LINK_MS) : null,
        userId: ctx.userId || null,
      });
    const r = await gravarNoOmie({
      ctx,
      companyId: t.companyId,
      moduloDoConnect: MODULO_DO_BOLETO,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: t.id },
      gravacao: { modulo: SERVICO_DO_BOLETO.modulo, metodo: SERVICO_DO_BOLETO.prorrogar, param: paramDaProrrogacao(t.omieTitleId, m.novo) },
      conferirAntes: async (cred) => recusaDe(await conferirTituloDoBoleto(cred, t, "com_boleto", deps.fetch)),
      aoGravar: (corpo) => {
        da.boleto = boletoDaResposta(corpo);
      },
      releitura: () => consultarTitulo(t.omieTitleId),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: t.companyId, kind: "RECEBER", entryId: t.id, consultado });
        await espelhar();
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await espelhar();
      } catch {
        // Fica para a próxima leitura.
      }
    }
    return resultado(r);
  });
}

function recusaDe(c: Conferencia): string | null {
  if (!c) return null;
  if ("recusa" in c) return c.recusa;
  return null;
}

// ─── Cancelar ───────────────────────────────────────────────────────────────

async function montarCancelamento(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versaoDaPrevia: string | null) {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "ler");
  if (!achado.ok) return achado;
  const t = achado.t;
  const g = boletoGerado(t);
  if (!g.ok) return g;
  const versao = versaoDoBoleto(t);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) return { ok: false as const, erro: MUDOU };
  const previa = previaDoCancelarBoleto({ registro: registro(t), numero: g.b.numero, linha: g.b.linhaDigitavel });
  return { ok: true as const, t, b: g.b, versao, previa };
}

export async function prepararCancelamento(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string): Promise<PreviaParaATela> {
  const m = await montarCancelamento(deps, ctx, entryId, null);
  if (!m.ok) return m;
  const recusa = await porta(ctx, "desfazer", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function cancelarBoleto(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(entryId, async () => {
    const m = await montarCancelamento(deps, ctx, entryId, versao);
    if (!m.ok) return m;
    const t = m.t;
    const espelhar = () =>
      deps.dados.espelharBoleto({
        tenantId: ctx.tenantId,
        companyId: t.companyId,
        entryId: t.id,
        omieTitleId: t.omieTitleId,
        situacao: "CANCELADO",
        origem: m.b.origem,
        boleto: null,
        linkAte: null,
        userId: ctx.userId || null,
      });
    const r = await gravarNoOmie({
      ctx,
      companyId: t.companyId,
      moduloDoConnect: MODULO_DO_BOLETO,
      nivel: "desfazer",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: t.id },
      gravacao: { modulo: SERVICO_DO_BOLETO.modulo, metodo: SERVICO_DO_BOLETO.cancelar, param: paramDoTitulo(t.omieTitleId) },
      conferirAntes: async (cred) => recusaDe(await conferirTituloDoBoleto(cred, t, "com_boleto", deps.fetch)),
      releitura: () => consultarTitulo(t.omieTitleId),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: t.companyId, kind: "RECEBER", entryId: t.id, consultado });
        await espelhar();
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await espelhar();
      } catch {
        // Fica para a próxima leitura.
      }
    }
    return resultado(r);
  });
}

// ─── Abrir o PDF (ObterBoleto) ──────────────────────────────────────────────

export type BoletoParaATela = { ok: true; link: string | null; linhaDigitavel: string | null; codigoBarras: string | null } | { ok: false; erro: string };

/**
 * O PDF e a linha do boleto. O link do Omie vale 24 horas: dentro disso, o
 * Connect usa o guardado; depois, pede outro (`ObterBoleto`, uma leitura).
 */
export async function obterBoleto(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string): Promise<BoletoParaATela> {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "ler");
  if (!achado.ok) return achado;
  const t = achado.t;
  const g = boletoGerado(t);
  if (!g.ok) return g;
  const recusa = await porta(ctx, "gravar", t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const b = g.b;
  if (b.link && b.linkAte && b.linkAte.getTime() > agora(deps).getTime()) return { ok: true, link: b.link, linhaDigitavel: b.linhaDigitavel, codigoBarras: b.codigoBarras };
  const c = await contaDaEmpresa(ctx.tenantId, t.companyId);
  if (!c.ok) return { ok: false, erro: c.erro };
  let lido: BoletoDoOmie | null;
  try {
    lido = boletoDaResposta(await chamarOmieNaFila(c.conta.cred, SERVICO_DO_BOLETO.modulo, SERVICO_DO_BOLETO.obter, paramDoTitulo(t.omieTitleId), { fetch: deps.fetch }));
  } catch (err) {
    return { ok: false, erro: `Não deu para buscar o boleto no Omie. ${traduzirFalhaDoOmie(err).mensagem}` };
  }
  if (!lido) return { ok: false, erro: "O Omie não devolveu o boleto deste título (foi cancelado lá?). Use \"Ler agora\" para trazer o que está lá." };
  await deps.dados.espelharBoleto({
    tenantId: ctx.tenantId,
    companyId: t.companyId,
    entryId: t.id,
    omieTitleId: t.omieTitleId,
    situacao: "GERADO",
    origem: b.origem,
    boleto: lido,
    linkAte: lido.link ? new Date(agora(deps).getTime() + VALIDADE_DO_LINK_MS) : null,
    userId: null,
  });
  return { ok: true, link: lido.link, linhaDigitavel: lido.linhaDigitavel ?? b.linhaDigitavel, codigoBarras: lido.codigoBarras ?? b.codigoBarras };
}

// ─── PIX ────────────────────────────────────────────────────────────────────

async function montarPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, codigoDaPrevia: string | null, versaoDaPrevia: string | null) {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "pix");
  if (!achado.ok) return achado;
  const t = achado.t;
  if (t.boleto?.pix?.situacao === "REGISTRADO") return { ok: false as const, erro: "Este título já tem PIX registrado. Copie o código ou cancele este antes de gerar outro." };
  const saldo = saldoEmAberto(t.valorCentavos, t.baixadoCentavos);
  if (saldo <= 0) return { ok: false as const, erro: "Título sem saldo em aberto: não há o que cobrar." };
  const versao = versaoDoBoleto(t);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) return { ok: false as const, erro: MUDOU };
  if (codigoDaPrevia !== null && !codigoValido(codigoDaPrevia)) return { ok: false as const, erro: "O pedido veio sem o código da prévia. Abra a prévia de novo antes de confirmar." };
  const codigo = codigoDaPrevia ?? novoCodigoDeIntegracao();
  const previa = previaDoGerarPix({ registro: registro(t), valorCentavos: saldo, codigoDeIntegracao: codigo });
  return { ok: true as const, t, saldo, codigo, versao, previa };
}

export async function prepararPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string): Promise<PreviaParaATela> {
  const m = await montarPix(deps, ctx, entryId, null, null);
  if (!m.ok) return m;
  const recusa = await porta(ctx, "gravar", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [m.codigo] };
}

export async function gerarPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, codigo: string, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(entryId, async () => {
    const m = await montarPix(deps, ctx, entryId, codigo, versao);
    if (!m.ok) return m;
    const t = m.t;
    const da: { pix: PixDoOmie | null } = { pix: null };
    const espelhar = (pix: PixDoOmie) => deps.dados.espelharPix({ tenantId: ctx.tenantId, companyId: t.companyId, entryId: t.id, omieTitleId: t.omieTitleId, pix, userId: ctx.userId || null });
    const r = await gravarNoOmie({
      ctx,
      companyId: t.companyId,
      moduloDoConnect: MODULO_DO_BOLETO,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: m.codigo,
      entidade: { tipo: "FinanceEntry", id: t.id },
      gravacao: { modulo: SERVICO_DO_PIX.modulo, metodo: SERVICO_DO_PIX.gerar, param: paramDoPix(t.omieTitleId, m.codigo, m.saldo) },
      conferirAntes: (cred) => conferirTitulo(cred, t.omieTitleId, fotoDoTitulo(t), deps.fetch),
      aoGravar: (corpo) => {
        da.pix = pixDaResposta(corpo);
      },
      releitura: (resposta) => ({
        modulo: SERVICO_DO_PIX.modulo,
        metodo: SERVICO_DO_PIX.obter,
        param: resposta?.codigos.nIdPix ? { nIdPix: Number(resposta.codigos.nIdPix) } : { cCodIntPix: m.codigo },
      }),
      aoReler: async (corpo) => {
        const pix = pixDaResposta(corpo) ?? da.pix;
        if (!pix) throw new Error(RELEITURA_ILEGIVEL);
        // O ObterPix pode não repetir o copia e cola: fica o da geração.
        await espelhar({ ...pix, copiaCola: pix.copiaCola ?? da.pix?.copiaCola ?? null, link: pix.link ?? da.pix?.link ?? null, codigoDeIntegracao: pix.codigoDeIntegracao ?? m.codigo });
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (r.ok && r.registro === null && r.resultado === "gravado" && da.pix) {
      try {
        await espelhar({ ...da.pix, codigoDeIntegracao: da.pix.codigoDeIntegracao ?? m.codigo });
      } catch {
        // Fica para depois.
      }
    }
    return resultado(r);
  });
}

async function montarCancelarPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versaoDaPrevia: string | null) {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "ler");
  if (!achado.ok) return achado;
  const t = achado.t;
  const pix = t.boleto?.pix;
  if (!pix || pix.situacao !== "REGISTRADO" || (!pix.id && !pix.codigoDeIntegracao)) return { ok: false as const, erro: "Este título não tem PIX registrado." };
  const versao = versaoDoBoleto(t);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) return { ok: false as const, erro: MUDOU };
  const previa = previaDoCancelarPix({ registro: registro(t), valorCentavos: saldoEmAberto(t.valorCentavos, t.baixadoCentavos) });
  return { ok: true as const, t, pix, versao, previa };
}

export async function prepararCancelarPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string): Promise<PreviaParaATela> {
  const m = await montarCancelarPix(deps, ctx, entryId, null);
  if (!m.ok) return m;
  const recusa = await porta(ctx, "desfazer", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function cancelarPix(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(entryId, async () => {
    const m = await montarCancelarPix(deps, ctx, entryId, versao);
    if (!m.ok) return m;
    const t = m.t;
    const cancelado: PixDoOmie = { ...m.pix, situacao: "CANCELADO" };
    const espelhar = () => deps.dados.espelharPix({ tenantId: ctx.tenantId, companyId: t.companyId, entryId: t.id, omieTitleId: t.omieTitleId, pix: cancelado, userId: ctx.userId || null });
    const r = await gravarNoOmie({
      ctx,
      companyId: t.companyId,
      moduloDoConnect: MODULO_DO_BOLETO,
      nivel: "desfazer",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: t.id },
      gravacao: { modulo: SERVICO_DO_PIX.modulo, metodo: SERVICO_DO_PIX.cancelar, param: paramDoCancelarPix(m.pix) },
      releitura: () => ({
        modulo: SERVICO_DO_PIX.modulo,
        metodo: SERVICO_DO_PIX.obter,
        param: m.pix.id ? { nIdPix: Number(m.pix.id) } : { cCodIntPix: m.pix.codigoDeIntegracao ?? "" },
      }),
      // Cancelado com sucesso: o espelho diz cancelado, mesmo se o ObterPix ainda não disser.
      aoReler: async () => {
        await espelhar();
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await espelhar();
      } catch {
        // Fica para depois.
      }
    }
    return resultado(r);
  });
}

// ─── Mandar ao cliente ──────────────────────────────────────────────────────

/**
 * Manda o boleto (e o PIX, se houver) ao cliente por e-mail, pelo SMTP do
 * escritório — o mesmo envio da régua de cobrança. O Omie não tem, pela API,
 * envio do boleto de um título avulso (o `cEnvBoleto` é só da OS da NFS-e).
 * O link do PDF vem do Omie na hora (vale 24 horas); a linha digitável vai
 * escrita, para o cliente pagar mesmo depois disso.
 */
export async function enviarAoCliente(deps: DependenciasDosBoletos, ctx: AuthContext, entryId: string, para: string): Promise<GravacaoParaATela> {
  const achado = tituloQueVai(await deps.dados.titulo(ctx.tenantId, entryId), "boleto");
  if (!achado.ok) return achado;
  const t = achado.t;
  const temBoleto = t.boleto?.situacao === "GERADO";
  const pix = t.boleto?.pix?.situacao === "REGISTRADO" ? t.boleto.pix : null;
  if (!temBoleto && !pix) return { ok: false, erro: "Gere o boleto ou o PIX antes de mandar ao cliente." };
  const recusa = await porta(ctx, "gravar", t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const lista = destinatarios(para);
  if (!lista.ok) return lista;
  if (!deps.enviarEmail) return { ok: false, erro: "O envio de e-mail não está disponível aqui." };
  let link: string | null = null;
  let linha: string | null = t.boleto?.linhaDigitavel ?? null;
  if (temBoleto) {
    const b = await obterBoleto(deps, ctx, entryId);
    if (!b.ok) return b;
    link = b.link;
    linha = b.linhaDigitavel ?? (b.codigoBarras ? b.codigoBarras : null);
  }
  const r = await deps.enviarEmail({
    tenantId: ctx.tenantId,
    para: lista.lista,
    empresaNome: t.empresaNome,
    sacadoNome: t.sacado.nome,
    valorCentavos: saldoEmAberto(t.valorCentavos, t.baixadoCentavos),
    vencimentoKey: t.boleto?.vencimentoKey ?? t.vencimentoKey,
    numeroDocumento: t.numeroDocumento,
    linhaDigitavel: linha,
    linkDoBoleto: link,
    pixCopiaCola: pix?.copiaCola ?? null,
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "finance.boleto_enviado",
    entityType: "FinanceEntry",
    entityId: t.id,
    ok: r.ok,
    metadata: { companyId: t.companyId, para: lista.lista, boleto: t.boleto?.numero ?? null, pix: pix !== null, ...(r.ok ? {} : { erro: r.erro }) },
  });
  if (!r.ok) return { ok: false, erro: r.erro };
  await deps.dados.registrarEnvio({ tenantId: ctx.tenantId, entryId: t.id, para: lista.lista.join(", "), userId: ctx.userId || null });
  return { ok: true, mensagem: `Mandado para ${lista.lista.join(", ")}.`, aviso: null };
}

// ─── Esperando remessa ──────────────────────────────────────────────────────

/**
 * Marca que os boletos foram na remessa gerada no Omie: saem do "Esperando
 * remessa". Só no Connect (o Omie não tem isso pela API); fica na auditoria.
 */
export async function marcarRemessa(deps: DependenciasDosBoletos, ctx: AuthContext, entryIds: string[]): Promise<{ ok: true; marcados: number } | { ok: false; erro: string }> {
  const ids = [...new Set(entryIds.filter(Boolean))].slice(0, 500);
  if (ids.length === 0) return { ok: false, erro: "Marque os boletos que foram na remessa." };
  for (const companyId of await deps.dados.empresasDosTitulos(ctx.tenantId, ids)) {
    const recusa = await porta(ctx, "gravar", companyId);
    if (recusa) return { ok: false, erro: recusa };
  }
  const marcados = await deps.dados.marcarRemessa({ tenantId: ctx.tenantId, entryIds: ids, userId: ctx.userId || null, agora: agora(deps) });
  for (const m of marcados) {
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "finance.boleto_remessa", entityType: "FinanceEntry", entityId: m.entryId, ok: true, metadata: { companyId: m.companyId } });
  }
  return { ok: true, marcados: marcados.length };
}

