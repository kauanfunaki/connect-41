// Empréstimo consignado no DP 2 (01/12/2026, funcionalidade-750).

import type { DescricaoDaAcao } from "../acoes";
import { c, e, x } from "./verbos";

export const ACOES_DP2_CONSIGNADO: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.consignado_cadastrado": c("cadastrou um contrato de empréstimo consignado no DP 2"),
  "folha.consignado_encerrado": e("encerrou um contrato de empréstimo consignado no DP 2"),
  "folha.consignado_excluido": x("excluiu um contrato de empréstimo consignado do DP 2"),
  // Importação pelo arquivo do Crédito do Trabalhador (funcionalidade-911).
  "folha.consignado_importado": c("importou os contratos do consignado do arquivo do Crédito do Trabalhador no DP 2"),
};
