// Conversão de doença em acidente do trabalho no DP 2 (01/12/2026, funcionalidade-864).

import type { DescricaoDaAcao } from "../acoes";
import { e } from "./verbos";

export const ACOES_DP2_DOENCA_EM_ACIDENTE: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.afastamento_convertido": e("converteu o afastamento por doença em acidente do trabalho no DP 2"),
};
