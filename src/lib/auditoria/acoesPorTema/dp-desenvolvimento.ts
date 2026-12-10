// Treinamentos e Avaliações de desempenho no padrão do DP (09/12/2026, MEL-1280):
// participantes em lote na turma (D-TRE-2, D-TRE-3) e a nota dada na grade do
// ciclo (D-AVA-1, D-AVA-2). O prefixo "folha." põe as frases na área do DP.

import type { DescricaoDaAcao } from "../acoes";
import { c, e, o } from "./verbos";

export const ACOES_DP_DESENVOLVIMENTO: Readonly<Record<string, DescricaoDaAcao>> = {
  "folha.treinamento_participantes_adicionados": c("adicionou participantes a uma turma de treinamento"),
  "folha.treinamento_situacao_marcada": e("marcou a situação de participantes de uma turma de treinamento"),
  "folha.avaliacao_nota_gravada": e("deu uma nota na grade de um ciclo de avaliação"),
  "folha.avaliacao_pessoas_incluidas": c("incluiu colaboradores num ciclo de avaliação"),
  "folha.avaliacao_desenvolvimento_salvo": e("salvou as observações e o plano de uma avaliação de desempenho"),
  // As exportações das telas de indicadores (X18: um "Exportar ▾" por tela).
  "gestao.exportacao.relatorio_de_pessoas": o("exportou um relatório de pessoas dos Indicadores de RH", { comNome: false }),
  "folha.exportacao_indicadores": o("exportou os indicadores ou o relatório montado do DP", { comNome: false }),
};
