// A guia por e-mail, com o PDF anexo (16/12/2026, FUN-1373): as regras, sem
// banco. Quem recebe, o que segura uma guia, quando a automática sai e o que a
// resposta do servidor de e-mail quer dizer. O lado do banco está em
// ./porEmailServidor.ts.

import { lerPapeis } from "@/lib/contatos/papeis";
import { emailValido } from "@/lib/validation/contato";

/** A espera da guia automática: é o tempo do "Cancelar envio". */
export const ESPERA_DO_AUTOMATICO_MIN = 15;
/**
 * Até quando a guia nova ainda sai sozinha. Depois disso (sem contato, servidor
 * parado), quem decide é uma pessoa: um contato cadastrado hoje não pode soltar
 * a guia da semana passada.
 */
export const JANELA_DO_AUTOMATICO_H = 48;
/** Quanto tempo um envio pode ficar "enviando" antes de ir para conferência. */
export const ENVIO_PRESO_MIN = 30;
/** Guia mais velha que isto não entra na fila: a fila é do que o cliente ainda vai pagar. */
export const DIAS_NA_FILA = 60;

const MINUTO = 60_000;

export type SituacaoDoEnvio = "ENVIANDO" | "ENVIADO" | "PARCIAL" | "FALHOU" | "CONFERIR" | "CANCELADO";
export type SituacaoDoDestinatario = "PENDENTE" | "ENVIANDO" | "ENVIADO" | "RECUSADO" | "FALHOU" | "CONFERIR";

export type Destinatario = { contatoId: string; nome: string; email: string };

/** Os contatos da empresa que recebem guias: papel marcado, ativo e com e-mail que serve. Um por endereço. */
export function destinatariosDaGuia(
  vinculos: readonly { roles: string; contact: { id: string; name: string; email: string | null; active: boolean } }[]
): Destinatario[] {
  const porEmail = new Map<string, Destinatario>();
  for (const v of vinculos) {
    if (!v.contact.active || !lerPapeis(v.roles).includes("recebe_guias")) continue;
    const email = (v.contact.email ?? "").trim();
    if (!emailValido(email)) continue;
    const chave = email.toLowerCase();
    if (!porEmail.has(chave)) porEmail.set(chave, { contatoId: v.contact.id, nome: v.contact.name, email });
  }
  return [...porEmail.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export type GuiaParaReemissao = { tipo: string; competencia: string | null; descricao: string };

// Os tipos com uma guia só por competência: emitir de novo é trocar a anterior.
// DARF (quotas), GNRE e ISS podem ter várias no mesmo mês, e ali dizer
// "substitui a anterior" faria o cliente deixar de pagar uma delas.
const UMA_POR_COMPETENCIA: ReadonlySet<string> = new Set(["DAS", "DAS_MEI", "DCTFWEB", "PARCELA", "FGTS"]);

/** A mesma chave em duas guias da empresa = a mais nova troca a mais velha. Nulo quando não dá para afirmar. */
export function chaveDaReemissao(g: GuiaParaReemissao): string | null {
  if (!g.competencia || !UMA_POR_COMPETENCIA.has(g.tipo)) return null;
  return `${g.tipo}|${g.competencia}|${g.descricao}`;
}

export type GuiaParaEnviar = { pagaEm: Date | null; vencimento: string | null; validoAte: string | null; temPdf: boolean; trocada: boolean };

/** Por que esta guia não vai ao cliente por e-mail; nulo quando pode ir. `hoje` em "AAAA-MM-DD". */
export function impedimentoDoEnvio(g: GuiaParaEnviar, hoje: string): string | null {
  if (g.pagaEm) return "A guia está marcada como paga.";
  const limite = g.validoAte ?? g.vencimento;
  if (limite && limite < hoje) return "A guia já venceu: emita outra com a data nova.";
  if (g.trocada) return "Há uma guia mais nova no lugar desta.";
  if (!g.temPdf) return "A guia está sem o PDF nos Arquivos.";
  return null;
}

/** Quando a guia automática sai, se ela sai sozinha; nulo quando é de antes de ligar ou já passou da janela. */
export function saidaAutomatica(criadaEm: Date, ligadoDesde: Date | null, agora: Date): Date | null {
  if (!ligadoDesde || criadaEm < ligadoDesde) return null;
  if (agora.getTime() - criadaEm.getTime() > JANELA_DO_AUTOMATICO_H * 60 * MINUTO) return null;
  return new Date(criadaEm.getTime() + ESPERA_DO_AUTOMATICO_MIN * MINUTO);
}

/** A situação do envio pela dos destinatários. Um "não sei" manda o envio inteiro para conferência. */
export function situacaoDoEnvio(situacoes: readonly SituacaoDoDestinatario[]): Exclude<SituacaoDoEnvio, "ENVIANDO" | "CANCELADO"> {
  if (situacoes.some((s) => s === "CONFERIR" || s === "ENVIANDO")) return "CONFERIR";
  const enviados = situacoes.filter((s) => s === "ENVIADO").length;
  if (enviados === 0) return "FALHOU";
  return enviados === situacoes.length ? "ENVIADO" : "PARCIAL";
}

export type ResultadoNoDestinatario = { situacao: "ENVIADO" | "RECUSADO" | "FALHOU" | "CONFERIR"; motivo: string | null };

const ANTES_DE_MANDAR = new Set(["EAUTH", "EDNS", "ECONNECTION", "ETLS", "ENOAUTH", "EOAUTH2", "EPROTOCOL"]);

/**
 * O que a falha do servidor de e-mail quer dizer. Só é "não saiu" quando dá para
 * afirmar; queda depois de começar a mandar a mensagem é "não sei", e fica para
 * uma pessoa conferir em vez de virar um segundo e-mail.
 */
export function lerFalhaDoSmtp(err: unknown): ResultadoNoDestinatario {
  const e = (err ?? {}) as { code?: string; command?: string; responseCode?: number; response?: string };
  const resposta = typeof e.response === "string" ? e.response.slice(0, 180) : null;
  if (e.code === "EENVELOPE" && e.command !== "MAIL FROM") return { situacao: "RECUSADO", motivo: resposta ?? "O servidor recusou o endereço." };
  if (e.code === "EAUTH") return { situacao: "FALHOU", motivo: "O servidor de e-mail recusou o usuário e a senha do escritório." };
  if (e.code && ANTES_DE_MANDAR.has(e.code)) return { situacao: "FALHOU", motivo: "Sem conexão com o servidor de e-mail do escritório." };
  if (e.command === "CONN") return { situacao: "FALHOU", motivo: "O servidor de e-mail do escritório não respondeu." };
  if (typeof e.responseCode === "number" && e.responseCode >= 400) return { situacao: "FALHOU", motivo: resposta ?? "O servidor de e-mail recusou a mensagem." };
  return { situacao: "CONFERIR", motivo: "A conexão caiu no meio do envio: não dá para saber se o e-mail saiu." };
}

/** Os CNPJs com pontuação que o texto do PDF cita, só dígitos e sem repetir. */
export function cnpjsDoPdf(texto: string): string[] {
  return [...new Set([...texto.matchAll(/(?<!\d)\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}(?!\d)/g)].map((m) => m[0].replace(/\D/g, "")))];
}

/**
 * O PDF parece de outra empresa: cita CNPJ, e nenhum é da raiz desta. Sem CNPJ
 * no texto (guia escaneada) ou na empresa, não há o que comparar.
 */
export function pdfDeOutraEmpresa(texto: string, cnpjDaEmpresa: string | null): boolean {
  const raiz = (cnpjDaEmpresa ?? "").replace(/\D/g, "").slice(0, 8);
  if (raiz.length < 8) return false;
  const citados = cnpjsDoPdf(texto);
  return citados.length > 0 && !citados.some((c) => c.startsWith(raiz));
}

/** "DAS do Simples Nacional - 11-2026 - Empresa.pdf": sem o que não vale em nome de arquivo. */
export function nomeDoAnexo(descricao: string, empresa: string): string {
  const limpo = `${descricao} - ${empresa}`.replace(/[\\/]/g, "-").replace(/[·:*?"<>|\r\n\t]+/g, " - ").replace(/\s+/g, " ").replace(/( - )(- )+/g, " - ").trim();
  return `${limpo.slice(0, 120).trim()}.pdf`;
}
