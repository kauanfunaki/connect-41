// Prioridade de um processo do Societário.
//
// Aparece e filtra — **não reordena a fila**. A ordem da fila é regra do setor
// (exigência antes de espera de órgão, o mais estourado no topo, ver `ordenarFila`),
// e prioridade marcada à mão passando na frente dela esconderia justamente a
// exigência parada, que é o que a tela existe para mostrar.
//
// Desde 04/12/2026 (MEL-1067) a escala da tela é a do Connect inteiro
// (`lib/prioridade.ts`): o NORMAL gravado é exibido como "Média", e o desenho é
// o `ui/Prioridade` (bandeira e texto), não mais um Selo. O valor no banco não
// muda.

import { NIVEL_DO_SOCIETARIO, ROTULO_DO_NIVEL, type NivelDePrioridade } from "@/lib/prioridade";

export const PRIORIDADES = ["BAIXA", "NORMAL", "ALTA", "URGENTE"] as const;

export type Prioridade = (typeof PRIORIDADES)[number];

/** O nível da escala única para o valor gravado. */
export function nivelDoProcesso(p: Prioridade): NivelDePrioridade {
  return NIVEL_DO_SOCIETARIO[p];
}

export const PRIORIDADE_LABEL: Record<Prioridade, string> = {
  BAIXA: ROTULO_DO_NIVEL.baixa,
  NORMAL: ROTULO_DO_NIVEL.media,
  ALTA: ROTULO_DO_NIVEL.alta,
  URGENTE: ROTULO_DO_NIVEL.urgente,
};

/** As opções do seletor do formulário (`SelectDePrioridade`). */
export const OPCOES_DE_PRIORIDADE_DO_PROCESSO = PRIORIDADES.map((p) => ({ valor: p, nivel: NIVEL_DO_SOCIETARIO[p] }));

export function ehPrioridade(valor: unknown): valor is Prioridade {
  return typeof valor === "string" && (PRIORIDADES as readonly string[]).includes(valor);
}
