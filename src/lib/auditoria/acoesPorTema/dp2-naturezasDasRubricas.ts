// Naturezas do eSocial preenchidas pelo papel da rubrica (07/12/2026, achado do envio do S-1010).

import type { DescricaoDaAcao } from "../acoes";
import { e } from "./verbos";

export const ACOES_DP2_NATUREZAS_DAS_RUBRICAS: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.naturezas_preenchidas": e("preencheu as naturezas do eSocial das rubricas do DP 2 pelo papel"),
};
