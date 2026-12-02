// Importação por planilha no DP 2 (01/12/2026, funcionalidade-860).

import type { DescricaoDaAcao } from "../acoes";
import { c } from "./verbos";

export const ACOES_DP2_IMPORTACAO_POR_PLANILHA: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.lancamentos_importados": c("importou lançamentos da competência por planilha no DP 2"),
  "folha.colaboradores_importados": c("importou colaboradores por planilha no DP 2"),
};
