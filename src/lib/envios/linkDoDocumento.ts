import { createHash, randomUUID } from "crypto";
import { codigoDerivado } from "@/lib/crypto";

// O link público de documento enviado ao cliente: /d/{token} (MEL-1157, 07/12/2026).
//
// Até aqui o token (32 bytes aleatórios) ficava em claro em
// ClientDocumentRecipient.token e valia para sempre: quem tivesse um dump do
// banco abria todos os documentos enviados. Agora:
// - O banco guarda só o SHA-256 do token (`tokenHash`), e é por ele que o link
//   é procurado.
// - O token é refeito no servidor quando sai um e-mail: HMAC-SHA256 do id da
//   linha com a SECRETS_ENCRYPTION_KEY (`codigoDerivado`). O lembrete e o
//   reenvio mandam o mesmo link, sem guardar o token. Trocar a chave muda o
//   token do próximo e-mail; o link já enviado continua valendo (o hash dele
//   está gravado) até vencer ou até sair outro e-mail para a mesma linha.
// - O link vence (`expiresAt`): LINK_DE_DOCUMENTO_VALIDADE_DIAS a partir do
//   último e-mail, 90 por padrão. O padrão é longo de propósito: o cliente
//   costuma abrir o documento semanas depois, e o lembrete renova o prazo.
// - Os links de antes (token em claro) continuam abrindo: o servidor, ao subir,
//   grava o hash deles e apaga o texto, com o prazo contado a partir daí
//   (src/lib/envios/tokensAntigos.ts).

export const VARIAVEL_DA_VALIDADE = "LINK_DE_DOCUMENTO_VALIDADE_DIAS";
export const VALIDADE_PADRAO_EM_DIAS = 90;
const VALIDADE_MAXIMA_EM_DIAS = 3650;
const DIA_EM_MS = 86_400_000;
/** O token tem 64 caracteres hexadecimais (o antigo e o novo). */
const FORMATO_DO_TOKEN = /^[0-9a-f]{64}$/;

/** Os dias de validade do link: a variável, se for um inteiro de 1 a 3650; senão, 90. */
export function validadeEmDias(valor: string | undefined = process.env[VARIAVEL_DA_VALIDADE]): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= VALIDADE_MAXIMA_EM_DIAS ? n : VALIDADE_PADRAO_EM_DIAS;
}

/** Até quando vale um link que sai agora. */
export function validoAte(agora: Date = new Date()): Date {
  return new Date(agora.getTime() + validadeEmDias() * DIA_EM_MS);
}

export function hashDoToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** O token do link de uma linha de destinatário: refeito do id, nunca guardado. */
export function tokenDoDestinatario(recipientId: string): string {
  return codigoDerivado("link-de-documento", recipientId);
}

/** O hash para procurar a linha pelo token do link, ou null se o texto nem tem a forma de um token. */
export function hashParaProcurar(token: string): string | null {
  return FORMATO_DO_TOKEN.test(token) ? hashDoToken(token) : null;
}

/** O link ainda abre? Linha antiga sem prazo (ainda não passada pelo servidor) abre. */
export function linkVigente(linha: { expiresAt: Date | null }, agora: Date = new Date()): boolean {
  return !linha.expiresAt || linha.expiresAt.getTime() > agora.getTime();
}

/** Os campos de uma linha de destinatário nova: o id escolhido aqui (o token sai dele), o hash e a validade. */
export function camposDaLinhaNova(agora: Date = new Date()): { id: string; tokenHash: string; expiresAt: Date } {
  const id = randomUUID();
  return { id, tokenHash: hashDoToken(tokenDoDestinatario(id)), expiresAt: validoAte(agora) };
}

/**
 * Para mandar um e-mail com o link da linha: o token e o que gravar antes de
 * mandar (o hash do token atual e a validade renovada). Na linha antiga, ou
 * depois de trocar a chave, o hash muda e o link anterior deixa de abrir: vale
 * o do e-mail novo.
 */
export function linkParaEnviar(recipientId: string, agora: Date = new Date()): { token: string; dados: { tokenHash: string; expiresAt: Date; token: null } } {
  const token = tokenDoDestinatario(recipientId);
  return { token, dados: { tokenHash: hashDoToken(token), expiresAt: validoAte(agora), token: null } };
}
