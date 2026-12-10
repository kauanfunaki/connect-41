// As participações em treinamento como lista (09/12/2026, MEL-1280, D-TRE-1 e
// X20): o recorte por prazo, a busca e o prazo da linha. Puro, sem banco: a aba
// Participações de Treinamentos e a aba Treinamentos dos Relatórios de pessoas
// usam a mesma regra sobre as linhas de `getRelatorioTreinamentos`.

import type { TreinamentoRow, TreinamentoSituacao } from "@/lib/relatoriosRH";
import type { SituacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { normalizar } from "@/lib/buscaDeTelas";

/** O recorte "Prazo" do Filtros, na ordem do que pede ação primeiro. */
export const PRAZOS_DA_PARTICIPACAO: readonly { value: string; label: string; situacao: TreinamentoSituacao }[] = [
  { value: "vencidos", label: "Vencidos", situacao: "VENCIDO" },
  { value: "a-vencer", label: "A vencer (60 dias)", situacao: "A_VENCER" },
  { value: "nao-realizados", label: "Não realizados", situacao: "PENDENTE" },
  { value: "em-dia", label: "Em dia", situacao: "VALIDO" },
  { value: "sem-validade", label: "Sem validade", situacao: "SEM_VALIDADE" },
];

export type RecorteDasParticipacoes = { busca?: string | null; prazo?: string | null; treinamento?: string | null };

export function filtrarParticipacoes(linhas: readonly TreinamentoRow[], r: RecorteDasParticipacoes): TreinamentoRow[] {
  const termo = normalizar(r.busca?.trim() ?? "");
  const situacao = PRAZOS_DA_PARTICIPACAO.find((p) => p.value === r.prazo)?.situacao ?? null;
  return linhas.filter(
    (l) =>
      (!termo || normalizar(l.personName).includes(termo) || normalizar(l.trainingName).includes(termo)) &&
      (!situacao || l.situacao === situacao) &&
      (!r.treinamento || l.trainingId === r.treinamento)
  );
}

/** Os três números de cima da tela: o que pede ação. */
export function totaisDasParticipacoes(linhas: readonly TreinamentoRow[]) {
  const conta = (s: TreinamentoSituacao) => linhas.filter((l) => l.situacao === s).length;
  return { vencidos: conta("VENCIDO"), aVencer: conta("A_VENCER"), naoRealizados: conta("PENDENTE") };
}

/**
 * O prazo da linha (`PrazoDaLinha`): selo só no vencido e no que vence em até
 * 60 dias; "Em dia" e "Sem validade" em texto apagado (X20). Quem não fez o
 * treinamento não tem validade: `null`.
 */
export function prazoDaParticipacao(l: Pick<TreinamentoRow, "situacao" | "diasParaVencer">): SituacaoDoPrazo | null {
  if (l.situacao === "VENCIDO") return { tipo: "vencido" };
  if (l.situacao === "A_VENCER") return { tipo: "perto", dias: Math.max(0, l.diasParaVencer ?? 0) };
  if (l.situacao === "VALIDO") return { tipo: "longe" };
  return null;
}

/** O texto de "sem data" do prazo: quem fez sem validade × quem ainda não fez. */
export const semDataDaParticipacao = (l: Pick<TreinamentoRow, "situacao">) => (l.situacao === "SEM_VALIDADE" ? "Sem validade" : "Não realizado");
