// A Configuração da empresa do DP em abas (09/12/2026, MEL-1280): o editar dos
// cadastros da empresa e o renomear do perfil.

import type { DescricaoDaAcao } from "../acoes";
import { e } from "./verbos";

export const ACOES_DP2_CONFIGURACAO: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.horario_editado": e("editou um horário de trabalho no DP"),
  "folha.nivel_editado": e("editou um nível salarial no DP"),
  "folha.medico_editado": e("editou um médico do ASO no DP"),
  "folha.ambiente_editado": e("editou um ambiente de trabalho no DP"),
  "folha.epi_editado": e("editou um EPI no DP"),
  "folha.funcao_editada": e("editou uma função no DP"),
  "folha.perfil_de_empresa_renomeado": e("renomeou um perfil de empresa no DP"),
  "folha.feriado_editado": e("editou um feriado estadual ou municipal"),
};
