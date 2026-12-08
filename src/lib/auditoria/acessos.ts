// A aba Acessos da Auditoria (08/12/2026, Notion 07/12, pontos 13 e 24, tema
// 3A, MEL-1112): quem entrou, quem saiu e a entrada recusada, numa palavra só
// na coluna "Acesso". O resto dos eventos de acesso (pediu o link da senha,
// trocou de escritório) segue com a frase.
//
// Puro, sem banco.

import type { AbaDaAuditoria } from "./filtros";
import type { TipoDeEvento } from "./tiposDeEvento";

/**
 * A contagem das abas pelos tipos do recorte. A Atividade soma todo tipo que
 * não é acesso — as Exclusões também estão nela, e a IA e o que mais entrar no
 * log por fora do `AuditLog` (a API) somam aqui sem mexer nesta conta.
 */
export function contagemDasAbas(porTipo: ReadonlyMap<TipoDeEvento, number>): Record<AbaDaAuditoria, number> {
  let atividade = 0;
  for (const [tipo, n] of porTipo) if (tipo !== "acesso") atividade += n;
  return { atividade, acessos: porTipo.get("acesso") ?? 0, exclusoes: porTipo.get("exclusoes") ?? 0 };
}

export type MomentoDoAcesso = "entrou" | "saiu" | "recusada";

export const ROTULO_DO_MOMENTO: Readonly<Record<MomentoDoAcesso, string>> = {
  entrou: "Entrou",
  saiu: "Saiu",
  recusada: "Recusada",
};

/**
 * Entrou, saiu ou foi recusada, pelo código da ação — no Connect e no portal.
 * O bloqueio por tentativas demais também é uma entrada recusada; qualquer
 * outro evento de acesso que deu errado, também.
 */
export function momentoDoAcesso(codigo: string, ok: boolean | null): MomentoDoAcesso | null {
  if (/^auth\.(portal\.)?login_(falhou|bloqueado)$/.test(codigo)) return "recusada";
  if (/^auth\.(portal\.)?login$/.test(codigo)) return ok === false ? "recusada" : "entrou";
  if (/^auth\.(portal\.)?logout$/.test(codigo)) return "saiu";
  if (codigo.startsWith("auth.") && ok === false) return "recusada";
  return null;
}
