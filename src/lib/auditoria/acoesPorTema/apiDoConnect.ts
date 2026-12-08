// A chave de API do escritório (07/12/2026, FUN-1161): quem criou, trocou e
// revogou. A chave nunca vai nos detalhes; só o nome e a pista (c41k_ab12…f9e0).
// As chamadas feitas com ela não são ação de cadastro: entram no log de
// chamadas e aparecem na Auditoria no tipo "API" (consultaDoLog.ts).

import type { DescricaoDaAcao } from "../acoes";
import { c, e } from "./verbos";

export const ACOES_DA_API_DO_CONNECT: Readonly<Record<string, DescricaoDaAcao>> = {
  "chave_api.create": c("criou a chave de API", { chaveDoNome: "nome" }),
  "chave_api.rotate": e("trocou a chave de API", { chaveDoNome: "nome" }),
  "chave_api.revoke": e("revogou a chave de API", { chaveDoNome: "nome" }),
};
