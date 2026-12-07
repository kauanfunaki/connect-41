// O envio ao eSocial pelo Assinador do Connect no DP 2 (07/12/2026, funcionalidade-668).

import type { DescricaoDaAcao } from "../acoes";
import { c } from "./verbos";

export const ACOES_DP2_ENVIO_ESOCIAL: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.esocial_envio": c("enviou um lote de eventos ao eSocial (produção restrita) pelo DP 2"),
  "folha.esocial_retorno": c("consultou o retorno de um lote do eSocial no DP 2"),
};
