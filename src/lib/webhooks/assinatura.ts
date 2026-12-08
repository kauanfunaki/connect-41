import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PREFIXO_DO_SEGREDO, TOLERANCIA_DA_ASSINATURA_S } from "./regras";

// A assinatura dos webhooks (08/12/2026, FUN-1218), à parte da regra (`regras.ts`)
// porque usa o crypto do Node e a tela importa a regra. `conferirAssinatura` é a
// conta que o cliente faz do lado dele — está aqui para o teste e para o guia.

/** O segredo novo do endpoint: whsec_ e 48 hexadecimais. */
export const novoSegredo = () => `${PREFIXO_DO_SEGREDO}${randomBytes(24).toString("hex")}`;

/** O valor do cabeçalho `Connect-Signature`: `t=<segundos>,v1=<HMAC-SHA256 de "t.corpo">`. */
export function assinar(segredo: string, t: number, corpo: string): string {
  return `t=${t},v1=${createHmac("sha256", segredo).update(`${t}.${corpo}`).digest("hex")}`;
}

/** O que o receptor confere: a assinatura bate e o horário está na janela de 5 minutos. */
export function conferirAssinatura(segredo: string, cabecalho: string, corpo: string, agoraS = Math.floor(Date.now() / 1000)): boolean {
  const partes = Object.fromEntries(cabecalho.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(partes.t);
  if (!Number.isInteger(t) || !partes.v1 || Math.abs(agoraS - t) > TOLERANCIA_DA_ASSINATURA_S) return false;
  const esperado = assinar(segredo, t, corpo).split("v1=")[1];
  const a = Buffer.from(esperado, "hex"), b = Buffer.from(partes.v1, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
