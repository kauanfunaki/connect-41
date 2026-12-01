// Bases de cálculo personalizadas no DP 2 (01/12/2026, funcionalidade-862).

import type { DescricaoDaAcao } from "../acoes";
import { c, e, x } from "./verbos";

export const ACOES_DP2_BASES_DE_CALCULO: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.base_de_calculo_salva": c("salvou uma base de cálculo do DP 2"),
  "folha.base_de_calculo_excluida": x("excluiu uma base de cálculo do DP 2"),
  "folha.rubrica_ligada_a_base": e("ligou uma rubrica a uma base de cálculo do DP 2"),
  "folha.rubrica_desligada_da_base": e("desligou uma rubrica da base de cálculo do DP 2"),
};
