// O envio ao eSocial pelo Assinador do Connect no DP 2 (07/12/2026, funcionalidade-668).
// Desde 15/12/2026 (FUN-1353) o ambiente é por empresa: vai nos detalhes do registro.

import type { DescricaoDaAcao } from "../acoes";
import { c } from "./verbos";

export const ACOES_DP2_ENVIO_ESOCIAL: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.esocial_envio": c("enviou um lote de eventos ao eSocial pelo DP"),
  "folha.esocial_retorno": c("consultou o retorno de um lote do eSocial no DP"),
  "folha.esocial_ambiente": c("escolheu o ambiente do eSocial de uma empresa no DP"),
};
