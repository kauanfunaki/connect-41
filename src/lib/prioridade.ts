// A prioridade do Connect: uma escala só (04/12/2026, MEL-1067, escolha B da
// página "Prioridade: um desenho só"). Regra escrita em
// docs/DESIGN-SYSTEM-PRIORIDADE.md; o desenho mora em `ui/Prioridade`.
//
// Cada módulo grava a prioridade do seu jeito — enum em português, enum em
// inglês, número —, e isso não muda: aqui só se converte o valor gravado para
// um dos quatro níveis que a tela mostra. Função pura, sem Prisma: a página do
// servidor e o componente do cliente importam daqui.

export const NIVEIS_DE_PRIORIDADE = ["baixa", "media", "alta", "urgente"] as const;

export type NivelDePrioridade = (typeof NIVEIS_DE_PRIORIDADE)[number];

export const ROTULO_DO_NIVEL: Record<NivelDePrioridade, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

/** O que a tela escreve quando a tarefa não tem prioridade (o nível 0 das Tarefas). */
export const SEM_PRIORIDADE = "Sem prioridade";

export function ehNivelDePrioridade(valor: unknown): valor is NivelDePrioridade {
  return typeof valor === "string" && (NIVEIS_DE_PRIORIDADE as readonly string[]).includes(valor);
}

/** Alta e Urgente pedem atenção: bandeira cheia e o texto na cor. */
export function pedeAtencao(nivel: NivelDePrioridade | null | undefined): boolean {
  return nivel === "alta" || nivel === "urgente";
}

/** "Baixa", "Média"… — ou "Sem prioridade". */
export function rotuloDaPrioridade(nivel: NivelDePrioridade | null | undefined): string {
  return nivel ? ROTULO_DO_NIVEL[nivel] : SEM_PRIORIDADE;
}

// ─── O valor gravado de cada módulo → o nível ─────────────────────────────────

/** Societário (`ProcessPriority`). O NORMAL gravado é exibido como "Média"; o valor no banco não muda. */
export const NIVEL_DO_SOCIETARIO: Record<"BAIXA" | "NORMAL" | "ALTA" | "URGENTE", NivelDePrioridade> = {
  BAIXA: "baixa",
  NORMAL: "media",
  ALTA: "alta",
  URGENTE: "urgente",
};

/** Chamados (`HelpdeskPriority`). */
export const NIVEL_DOS_CHAMADOS: Record<"BAIXA" | "MEDIA" | "ALTA" | "URGENTE", NivelDePrioridade> = {
  BAIXA: "baixa",
  MEDIA: "media",
  ALTA: "alta",
  URGENTE: "urgente",
};

/** Transferências (`HandoffPriority`). */
export const NIVEL_DAS_TRANSFERENCIAS: Record<"LOW" | "MEDIUM" | "HIGH" | "URGENT", NivelDePrioridade> = {
  LOW: "baixa",
  MEDIUM: "media",
  HIGH: "alta",
  URGENT: "urgente",
};

/** Vagas do Recrutamento (`VagaPrioridade`): escala sem Urgente. */
export const NIVEL_DAS_VAGAS: Record<"BAIXA" | "MEDIA" | "ALTA", NivelDePrioridade> = {
  BAIXA: "baixa",
  MEDIA: "media",
  ALTA: "alta",
};

/** Análises do CFO na DRE (`lib/dre/cfo.ts`): escala sem Urgente, gravada pelo rótulo. */
export const NIVEL_DA_DRE: Record<"Baixa" | "Média" | "Alta", NivelDePrioridade> = {
  Baixa: "baixa",
  Média: "media",
  Alta: "alta",
};

/** Controle interno (`TechInternalItem.priority`): 0 Baixa, 1 Média, 2 Alta, 3 Urgente. */
export function nivelDoControleInterno(valor: number): NivelDePrioridade {
  return NIVEIS_DE_PRIORIDADE[Math.min(Math.max(Math.trunc(valor), 0), 3)];
}

/**
 * Quadro de tarefas (`PipelineItem.priority`): 0 é "Sem prioridade" (a tarefa
 * nasce assim), 1 Alta, 2 Urgente. Sem Baixa nem Média.
 */
export function nivelDaTarefa(valor: number): NivelDePrioridade | null {
  if (valor >= 2) return "urgente";
  if (valor === 1) return "alta";
  return null;
}
