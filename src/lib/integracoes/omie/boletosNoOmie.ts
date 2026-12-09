// Boletos e PIX das contas a receber pelo Omie — as regras puras (08/12/2026,
// FUN-1263, módulo 6 do plano do BPO, MEL-1150). O fluxo de cada ação está em
// ./boletosNoOmieFluxo.ts; a gravação passa pela base (./gravacaoServidor.ts).
//
// Decisão do Kauan (08/12/2026), caminho A: a remessa CNAB continua sendo
// gerada no Omie — a API do Omie não tem remessa nem retorno. O Connect gera,
// prorroga e cancela o boleto (e o PIX) do título pelo Omie, manda ao cliente
// e mostra quais boletos esperam remessa. A baixa do retorno continua no Omie;
// a leitura das contas a traz para o Connect.
//
// ─── Os métodos (developer.omie.com.br, lidos em 08/12/2026) ────────────────
//
// `financas/contareceberboleto`:
//   GerarBoleto, ObterBoleto, CancelarBoleto: { nCodTitulo } ou
//     { cCodIntTitulo }. ProrrogarBoleto: o mesmo e `dDtVenc` ("dd/mm/aaaa").
//   Resposta de Gerar, Obter e Prorrogar: cLinkBoleto (o PDF; o link vale 24
//     horas — depois, ObterBoleto de novo), cCodStatus ("0" é sucesso),
//     cDesStatus, dDtEmBol, cNumBoleto, cCodBarras, cNumBancario, nPerJuros,
//     nPerMulta e os descontos condicionais. Do Cancelar: cCodStatus e
//     cDesStatus. **Sem código de integração** (o boleto é do título) e sem
//     a linha digitável: ela é montada do código de barras (`linhaDigitavel`).
// `financas/pix`:
//   GerarPix: cCodIntPix (o código do Connect), nCodTitulo, vValor (nIdConta
//     e nIdCliente não vão quando vai o título). Resposta: nIdPix, cCodIntPix,
//     nCodTitulo, cUrlPix (o PDF do QR Code), cQrCode, cCopiaCola,
//     cCodStatus, cDescStatus.
//   ObterPix: nIdPix, cCodIntPix ou nCodTitulo; responde o PIX com cStatus
//     (REGISTRADO, LIQUIDADO ou CANCELADO).
//   CancelarPix: nIdPix ou cCodIntPix e `lDel` — **o padrão do Omie é true,
//     que exclui a conta a receber junto**. O Connect manda sempre false.
// `financas/mf` ListarMovimentos: `detalhes.cNumBoleto` e
//   `detalhes.cCodigoBarras` — é por eles que a leitura acha o boleto gerado
//   direto no Omie.
// `financas/contareceber` ConsultarContaReceber: a estrutura `boleto`
//   (cGerado, dDtEmBol, cNumBoleto, cNumBancario).
//
// A conta corrente não é consultada antes de gerar (medição de 09/12/2026,
// decisão D4 do Kauan): o `bol_sn` do ConsultarContaCorrente não diz se a
// conta emite boleto — na carteira medida, a única conta que gera boleto não
// vem com `bol_sn` "S" —, e o `cobr_sn` vem "S" em contas que nunca geraram.
// Quem sabe é o Omie: o GerarBoleto recusa a conta sem cobrança, e o erro
// dele aparece traduzido, como nas outras gravações. O Connect só recusa
// antes o título sem conta corrente.
//
// **Nada disto foi visto numa resposta real ainda**, fora o `cNumBoleto` do
// ListarMovimentos e a estrutura `boleto` do ConsultarContaReceber (medição de
// 09/12). Também não está na documentação: a situação da remessa ou do
// registro do boleto no banco — por isso o "Esperando remessa" é a marca que a
// pessoa põe no Connect depois de gerar a remessa no Omie (`remittanceMarkedAt`),
// e só para o boleto que o Connect gerou ou prorrogou: o boleto gerado direto
// no Omie entra já na remessa, que é feita lá (decisão D3, 09/12); se o PIX do
// título usa a conta do título ou a omie.CASH; e um envio do boleto por e-mail
// pela API (o `cEnvBoleto` existe só na OS da NFS-e) — o Connect manda pelo
// e-mail dele.
//
// Puro e sem `node:` — a tela importa os tipos e a linha digitável.

import { formatarReaisDeCentavos } from "@/lib/format";
import { montarPrevia, type PreviaDaGravacao } from "./gravacao";
import { chaveDaDataDoOmie, dataBr, dataDoOmie, reaisDoOmie } from "./contasNoOmie";

export const SERVICO_DO_BOLETO = {
  modulo: "financas/contareceberboleto",
  gerar: "GerarBoleto",
  prorrogar: "ProrrogarBoleto",
  cancelar: "CancelarBoleto",
  obter: "ObterBoleto",
} as const;

export const SERVICO_DO_PIX = { modulo: "financas/pix", gerar: "GerarPix", obter: "ObterPix", cancelar: "CancelarPix" } as const;

/** O módulo do Connect cujo setor gera o boleto: o de Contas a receber. */
export const MODULO_DO_BOLETO = "bpo_contas_receber";

/** O link do PDF vale 24 horas no Omie; o Connect o reusa por 23. */
export const VALIDADE_DO_LINK_MS = 23 * 60 * 60 * 1000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());
const digitos = (v: unknown) => texto(v).replace(/\D/g, "");

// ─── A linha digitável ──────────────────────────────────────────────────────

/** O dígito do módulo 10 da linha digitável (pesos 2 e 1 da direita para a esquerda). */
export function modulo10(campo: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = campo.length - 1; i >= 0; i--) {
    const p = Number(campo[i]) * peso;
    soma += p > 9 ? Math.floor(p / 10) + (p % 10) : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

/** O dígito geral do código de barras (módulo 11, pesos 2 a 9; 0, 10 e 11 viram 1). */
export function modulo11DoBoleto(semDigito: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = semDigito.length - 1; i >= 0; i--) {
    soma += Number(semDigito[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = 11 - (soma % 11);
  return resto === 0 || resto === 10 || resto === 11 ? 1 : resto;
}

const formatarLinha = (l: string) => `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l.slice(32, 33)} ${l.slice(33)}`;

/**
 * A linha digitável do boleto, formatada ("00190.00009 01234.567004 …"), do
 * código de barras de 44 dígitos (o `cCodBarras` do Omie) — a linha é o
 * código em outra ordem, com um dígito por campo. Se o Omie já mandar a linha
 * (47 dígitos), só formata. Outro tamanho (boleto de convênio, campo vazio):
 * nulo, e a tela mostra o código como veio.
 */
export function linhaDigitavel(codigo: unknown): string | null {
  const d = digitos(codigo);
  if (d.length === 47) return formatarLinha(d);
  if (d.length !== 44) return null;
  const livre = d.slice(19);
  const c1 = d.slice(0, 4) + livre.slice(0, 5);
  const c2 = livre.slice(5, 15);
  const c3 = livre.slice(15, 25);
  const linha = `${c1}${modulo10(c1)}${c2}${modulo10(c2)}${c3}${modulo10(c3)}${d[4]}${d.slice(5, 19)}`;
  return formatarLinha(linha);
}

// ─── Os parâmetros ──────────────────────────────────────────────────────────

const inteiroOuTexto = (codigo: string) => (/^\d+$/.test(codigo) ? Number(codigo) : codigo);

export const paramDoTitulo = (codigoOmie: string) => ({ nCodTitulo: inteiroOuTexto(codigoOmie) });

export const paramDaProrrogacao = (codigoOmie: string, vencimentoKey: string) => ({ nCodTitulo: inteiroOuTexto(codigoOmie), dDtVenc: dataDoOmie(vencimentoKey) });

export const paramDoPix = (codigoOmie: string, codigoDeIntegracao: string, valorCentavos: number) => ({
  cCodIntPix: codigoDeIntegracao,
  nCodTitulo: inteiroOuTexto(codigoOmie),
  vValor: reaisDoOmie(valorCentavos),
});

/** Cancelar o PIX **sem** excluir a conta a receber (o `lDel` do Omie vem true por padrão). */
export const paramDoCancelarPix = (pix: { id: string | null; codigoDeIntegracao: string | null }) => ({
  ...(pix.id ? { nIdPix: inteiroOuTexto(pix.id) } : { cCodIntPix: pix.codigoDeIntegracao ?? "" }),
  lDel: false,
});

// ─── As respostas ───────────────────────────────────────────────────────────

/** O boleto como o Connect o guarda, do que o Omie respondeu. */
export type BoletoDoOmie = {
  numero: string | null;
  numeroBancario: string | null;
  codigoBarras: string | null;
  linhaDigitavel: string | null;
  emissaoKey: string | null;
  /** O PDF; vale 24 horas. */
  link: string | null;
};

/**
 * A resposta de GerarBoleto, ObterBoleto ou ProrrogarBoleto. Nula quando não
 * há boleto nela (status de erro, ou nem número nem código de barras).
 */
export function boletoDaResposta(corpo: unknown): BoletoDoOmie | null {
  const o = obj(corpo);
  const status = texto(o.cCodStatus);
  if (status && status !== "0") return null;
  const numero = texto(o.cNumBoleto).slice(0, 30) || null;
  const codigoBarras = digitos(o.cCodBarras).slice(0, 70) || null;
  if (!numero && !codigoBarras) return null;
  const link = texto(o.cLinkBoleto);
  return {
    numero,
    numeroBancario: texto(o.cNumBancario).slice(0, 30) || null,
    codigoBarras,
    linhaDigitavel: linhaDigitavel(codigoBarras),
    emissaoKey: chaveDaDataDoOmie(o.dDtEmBol),
    link: /^https:\/\//i.test(link) ? link.slice(0, 500) : null,
  };
}

/** O boleto do título no ListarMovimentos. `presente` falso: o campo nem veio — a leitura não mexe no que o Connect sabe. */
export function boletoNoMovimento(item: unknown): { presente: boolean; numero: string | null; codigoBarras: string | null } {
  const d = obj(obj(item).detalhes);
  const presente = "cNumBoleto" in d;
  const numero = texto(d.cNumBoleto).slice(0, 30);
  return { presente, numero: numero && numero !== "0" ? numero : null, codigoBarras: digitos(d.cCodigoBarras).slice(0, 70) || null };
}

/** O boleto do título como está no espelho do Connect (a tabela `omie_boletos`). */
export type BoletoNoEspelho = { status: string | null; number: string | null; barcode: string | null; origin: string };

/** Os campos que a leitura grava no boleto (os nomes das colunas). */
export type CamposDaLeitura = {
  status: "GERADO";
  number: string;
  barcode?: string;
  digitableLine?: string | null;
  origin?: "OMIE";
  remittanceMarkedAt?: Date;
  remittanceMarkedById?: null;
  sentAt?: null;
  sentTo?: null;
  sentById?: null;
  pdfUrl?: null;
  pdfUrlExpiresAt?: null;
};

export type MudancaDaLeitura = { tipo: "nada" } | { tipo: "criar"; campos: CamposDaLeitura } | { tipo: "atualizar"; campos: CamposDaLeitura } | { tipo: "cancelar" };

/**
 * O que a leitura das contas faz com o boleto de um título, pelo `cNumBoleto`
 * do movimento (`lido`; título cujo movimento não trouxe o campo nem chega
 * aqui — a leitura não mexe no que não sabe).
 *
 * - Boleto que o Connect não conhecia (título sem boleto no espelho, ou com um
 *   número diferente, ou o de antes cancelado) **nasceu no Omie**: entra com
 *   origem OMIE e **já na remessa**, na data da leitura — a remessa dele é
 *   feita lá, onde ele nasceu (decisão D3 do Kauan; na medição de 09/12, a
 *   conta que usa boleto tinha centenas em aberto, todos já na remessa do
 *   Omie). A leitura não traz a data de emissão do boleto, por isso vale a da
 *   leitura. Não aparece em "Esperando remessa": só o boleto gerado ou
 *   prorrogado pelo Connect espera a marca.
 * - O mesmo boleto, com o número ou o código de barras completado: só os
 *   campos, e a remessa fica como estava.
 * - Campo vazio: só o boleto que veio da leitura sai pela leitura. O gerado
 *   pelo Connect só se cancela pelo Connect (o campo vazio no Omie ainda não
 *   foi visto numa resposta real, e não vale apagar um boleto por ele).
 */
export function mudancaDaLeitura(atual: BoletoNoEspelho | null, lido: { numero: string | null; codigoBarras: string | null }, agora: Date): MudancaDaLeitura {
  if (!lido.numero) return atual?.status === "GERADO" && atual.origin === "OMIE" ? { tipo: "cancelar" } : { tipo: "nada" };
  if (atual?.status === "GERADO" && atual.number === lido.numero && (!lido.codigoBarras || atual.barcode === lido.codigoBarras)) return { tipo: "nada" };
  // Cancelado pelo Connect e o Omie ainda mostra o mesmo número: vale o cancelamento.
  if (atual?.status === "CANCELADO" && atual.number === lido.numero) return { tipo: "nada" };
  const campos: CamposDaLeitura = {
    status: "GERADO",
    number: lido.numero,
    ...(lido.codigoBarras ? { barcode: lido.codigoBarras, digitableLine: linhaDigitavel(lido.codigoBarras) } : {}),
  };
  const nasceuNoOmie = { origin: "OMIE", remittanceMarkedAt: agora, remittanceMarkedById: null } as const;
  if (!atual) return { tipo: "criar", campos: { ...campos, ...nasceuNoOmie } };
  const outro = atual.number !== null && atual.number !== lido.numero;
  if (outro || atual.status !== "GERADO") {
    // Boleto novo: o envio e o PDF do de antes não valem para ele.
    return { tipo: "atualizar", campos: { ...campos, ...nasceuNoOmie, sentAt: null, sentTo: null, sentById: null, pdfUrl: null, pdfUrlExpiresAt: null } };
  }
  return { tipo: "atualizar", campos };
}

/** O boleto na resposta do ConsultarContaReceber (a estrutura `boleto`). `gerado` nulo: não veio. */
export function boletoNaConsulta(corpo: unknown): { gerado: boolean | null; numero: string | null; numeroBancario: string | null; emissaoKey: string | null } {
  const raiz = obj(corpo);
  const c = obj(raiz.conta_receber_cadastro ?? raiz);
  const b = obj(c.boleto);
  const g = texto(b.cGerado).toUpperCase();
  return {
    gerado: g === "S" ? true : g === "N" ? false : null,
    numero: texto(b.cNumBoleto).slice(0, 30) || null,
    numeroBancario: texto(b.cNumBancario).slice(0, 30) || null,
    emissaoKey: chaveDaDataDoOmie(b.dDtEmBol),
  };
}

export type SituacaoDoPix = "REGISTRADO" | "LIQUIDADO" | "CANCELADO";

export type PixDoOmie = {
  id: string | null;
  codigoDeIntegracao: string | null;
  copiaCola: string | null;
  /** O PDF do QR Code. */
  link: string | null;
  situacao: SituacaoDoPix;
};

/** A resposta de GerarPix ou ObterPix. Nula sem o PIX (sem id nem copia e cola). */
export function pixDaResposta(corpo: unknown): PixDoOmie | null {
  const o = obj(corpo);
  const status = texto(o.cCodStatus);
  if (status && status !== "0") return null;
  const id = texto(o.nIdPix);
  const copiaCola = texto(o.cCopiaCola);
  if ((!id || id === "0") && !copiaCola) return null;
  const s = texto(o.cStatus).toUpperCase();
  const link = texto(o.cUrlPix);
  return {
    id: id && id !== "0" ? id.slice(0, 30) : null,
    codigoDeIntegracao: texto(o.cCodIntPix).slice(0, 60) || null,
    copiaCola: copiaCola.slice(0, 2000) || null,
    link: /^https:\/\//i.test(link) ? link.slice(0, 500) : null,
    situacao: s === "LIQUIDADO" || s === "CANCELADO" ? s : "REGISTRADO",
  };
}

// ─── A prévia ───────────────────────────────────────────────────────────────

const reais = (c: number) => formatarReaisDeCentavos(c);

export function previaDoGerarBoleto(p: { registro: string; vencimentoKey: string; valorCentavos: number; saldoCentavos: number; conta: string; avisos?: string[] }): PreviaDaGravacao {
  return montarPrevia({
    acao: "conta_receber.boleto.gerar",
    tipo: "incluir",
    titulo: "Gerar o boleto no Omie",
    registro: p.registro,
    antes: null,
    depois: { conta: p.conta, vencimento: dataBr(p.vencimentoKey), valor: reais(p.valorCentavos), aberto: p.saldoCentavos !== p.valorCentavos ? reais(p.saldoCentavos) : null },
    rotulos: { conta: "Conta corrente", vencimento: "Vencimento", valor: "Valor do título", aberto: "Em aberto" },
    codigoDeIntegracao: "",
    avisos: [
      "Depois de gerar, o boleto espera a remessa: gere a remessa de cobrança no Omie e mande ao banco (caminho A — a remessa continua no Omie).",
      ...(p.avisos ?? []),
    ],
  });
}

export function previaDaProrrogacao(p: { registro: string; numero: string | null; antesKey: string; depoisKey: string }): PreviaDaGravacao {
  return montarPrevia({
    acao: "conta_receber.boleto.prorrogar",
    tipo: "alterar",
    titulo: "Prorrogar o boleto no Omie",
    registro: p.registro,
    antes: { vencimento: dataBr(p.antesKey) },
    depois: { vencimento: dataBr(p.depoisKey) },
    rotulos: { vencimento: "Vencimento do boleto" },
    codigoDeIntegracao: "",
    avisos: [
      `O Omie prorroga o boleto${p.numero ? ` nº ${p.numero}` : ""} e o vencimento do título. Se o boleto já foi registrado no banco, a prorrogação também vai na remessa: gere a remessa no Omie de novo.`,
    ],
  });
}

export function previaDoCancelarBoleto(p: { registro: string; numero: string | null; linha: string | null }): PreviaDaGravacao {
  return montarPrevia({
    acao: "conta_receber.boleto.cancelar",
    tipo: "desfazer",
    titulo: "Cancelar o boleto no Omie",
    registro: p.registro,
    antes: { boleto: [p.numero ? `nº ${p.numero}` : null, p.linha].filter(Boolean).join(" · ") || "gerado" },
    depois: { boleto: "cancelado" },
    rotulos: { boleto: "Boleto" },
    codigoDeIntegracao: "",
    avisos: ["O título continua em aberto no Omie. Se o boleto já foi registrado no banco, a baixa dele no banco também vai na remessa: gere a remessa no Omie."],
  });
}

export function previaDoGerarPix(p: { registro: string; valorCentavos: number; codigoDeIntegracao: string }): PreviaDaGravacao {
  return montarPrevia({
    acao: "conta_receber.pix.gerar",
    tipo: "incluir",
    titulo: "Gerar o PIX no Omie",
    registro: p.registro,
    antes: null,
    depois: { valor: reais(p.valorCentavos) },
    rotulos: { valor: "Valor do PIX" },
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: ["O PIX vale o que está em aberto no título. Pago, o Omie baixa o título e a leitura traz a baixa para cá."],
  });
}

export function previaDoCancelarPix(p: { registro: string; valorCentavos: number | null }): PreviaDaGravacao {
  return montarPrevia({
    acao: "conta_receber.pix.cancelar",
    tipo: "desfazer",
    titulo: "Cancelar o PIX no Omie",
    registro: p.registro,
    antes: { pix: p.valorCentavos !== null ? `registrado, ${reais(p.valorCentavos)}` : "registrado" },
    depois: { pix: "cancelado" },
    rotulos: { pix: "PIX" },
    codigoDeIntegracao: "",
    avisos: ["Só o PIX é cancelado: a conta a receber continua no Omie."],
  });
}

// ─── Esperando remessa ──────────────────────────────────────────────────────

export type BoletoEsperandoRemessa = {
  entryId: string;
  cliente: string;
  numero: string | null;
  numeroBancario: string | null;
  vencimentoKey: string | null;
  valorCentavos: number;
  emissaoKey: string | null;
  origem: "CONNECT" | "OMIE";
  /** A conta corrente do título; nula sem conta. */
  conta: { id: string; nome: string; banco: string | null } | null;
};

export type GrupoDaRemessa = { chave: string; conta: string; banco: string | null; boletos: BoletoEsperandoRemessa[]; totalCentavos: number };

/**
 * Os boletos por conta corrente — é por conta que o Omie gera a remessa. A
 * ordem: as contas pelo nome, "Sem conta corrente" no fim; dentro de cada uma,
 * pelo vencimento.
 */
export function agruparPorConta(boletos: readonly BoletoEsperandoRemessa[]): GrupoDaRemessa[] {
  const grupos = new Map<string, GrupoDaRemessa>();
  for (const b of boletos) {
    const chave = b.conta?.id ?? "";
    const g = grupos.get(chave) ?? { chave, conta: b.conta?.nome ?? "Sem conta corrente", banco: b.conta?.banco ?? null, boletos: [], totalCentavos: 0 };
    g.boletos.push(b);
    g.totalCentavos += b.valorCentavos;
    grupos.set(chave, g);
  }
  for (const g of grupos.values()) g.boletos.sort((a, b) => (a.vencimentoKey ?? "9999").localeCompare(b.vencimentoKey ?? "9999") || a.cliente.localeCompare(b.cliente, "pt-BR"));
  return [...grupos.values()].sort((a, b) => (a.chave === "" ? 1 : b.chave === "" ? -1 : a.conta.localeCompare(b.conta, "pt-BR")));
}

// ─── O e-mail ───────────────────────────────────────────────────────────────

/** Os endereços do "Para", separados por vírgula ou ponto e vírgula; até cinco, conferidos. */
export function destinatarios(para: string): { ok: true; lista: string[] } | { ok: false; erro: string } {
  const lista = [...new Set(para.split(/[;,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (lista.length === 0) return { ok: false, erro: "Informe o e-mail do cliente." };
  if (lista.length > 5) return { ok: false, erro: "No máximo cinco endereços." };
  const errado = lista.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 180);
  if (errado) return { ok: false, erro: `E-mail inválido: ${errado}` };
  return { ok: true, lista };
}
