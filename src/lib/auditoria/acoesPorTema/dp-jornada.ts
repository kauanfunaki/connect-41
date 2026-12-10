// Horas extras e escala do DP (09/12/2026, MEL-1280, escolhas H1 e S1): o
// lançamento e a aprovação pela fila de Horas extras, e a escala montada de
// uma vez na tela de Escalas.

import type { DescricaoDaAcao } from "../acoes";
import { c, e } from "./verbos";

export const ACOES_DP_JORNADA: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.hora_extra_lancada": c("lançou horas extras no DP"),
  "folha.hora_extra_aprovada": e("aprovou horas extras no DP"),
  "folha.hora_extra_reprovada": e("reprovou horas extras no DP"),
  "folha.escala_montada": c("montou a escala de trabalho no DP"),
};
