import { timingSafeEqual } from "node:crypto";

// Quem pode ficar com uma assinatura de push (05/12/2026, BUG-1102).
//
// O `endpoint` da assinatura é único no banco inteiro, e o salvar fazia upsert
// por ele: quem mandasse o endpoint do navegador de outra pessoa, de qualquer
// escritório, passava a assinatura para a própria conta — a vítima deixava de
// receber os avisos. Mas o mesmo navegador que troca de conta reaproveita o
// endpoint e precisa passar a avisar a conta nova.
//
// O que separa os dois casos é a chave `auth` da assinatura: ela nasce no
// navegador e só ele (e o Connect, que a guardou) a conhece. Quem refaz a
// assinatura no mesmo navegador manda a mesma `auth`; quem só sabe o endpoint
// não tem como mandá-la.

export type DecisaoDaAssinatura = "criar" | "atualizar" | "recusar";

export interface DonoDaAssinatura {
  /** `tenantId:userId` (ou `tenantId:portalUserId`). */
  dono: string;
  auth: string;
}

function mesmaChave(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** O que fazer com a assinatura que chegou, dada a que já existe com o mesmo endpoint. */
export function decidirAssinatura(existente: DonoDaAssinatura | null, nova: DonoDaAssinatura): DecisaoDaAssinatura {
  if (!existente) return "criar";
  if (existente.dono === nova.dono) return "atualizar";
  // Outra conta: só o mesmo navegador (mesma `auth`) leva a assinatura.
  return mesmaChave(existente.auth, nova.auth) ? "atualizar" : "recusar";
}

export const MENSAGEM_DA_ASSINATURA_RECUSADA = "Este navegador já recebe os avisos de outra conta. Desative e ative de novo as notificações nele.";
