// Excluir e desativar rubrica do DP pelo "⋯" da lista (15/12/2026, MEL-1349).

import type { DescricaoDaAcao } from "../acoes";
import { e, x } from "./verbos";

export const ACOES_DP2_RUBRICAS: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.rubrica_excluida": x("excluiu a rubrica do DP"),
  "folha.rubrica_desativada": e("desativou a rubrica do DP"),
};
