// Cadastro dos dependentes pelo nome no DP 2 (07/12/2026, achados das funcionalidades 762 e 776).

import type { DescricaoDaAcao } from "../acoes";
import { c, x } from "./verbos";

export const ACOES_DP2_DEPENDENTES: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.dependente_cadastrado": c("cadastrou um dependente de colaborador no DP 2"),
  "folha.dependente_excluido": x("excluiu um dependente de colaborador do DP 2"),
};
