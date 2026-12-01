// Processos, registro preliminar e cessão no eSocial do DP 2 (01/12/2026, funcionalidade-756).

import type { DescricaoDaAcao } from "../acoes";
import { c } from "./verbos";

export const ACOES_DP2_EVENTOS_DE_PROCESSOS: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.esocial_processo": c("gerou o evento de processo administrativo ou judicial (S-1070) no DP 2"),
  "folha.esocial_registro_preliminar": c("gerou o registro preliminar do trabalhador (S-2190) no DP 2"),
  "folha.esocial_cessao": c("gerou o evento de cessão (S-2231) no DP 2"),
  "folha.esocial_processo_trabalhista": c("gerou o evento de processo trabalhista (S-2500) no DP 2"),
  "folha.esocial_tributos_processo": c("gerou os tributos do processo trabalhista (S-2501) no DP 2"),
};
