// A hora extra aprovada vira lançamento na competência (07/12/2026, MIG-1173,
// etapa 3 do DP único, decisão 3). A tela de Horas extras é a aprovação; o
// cálculo é o da folha do DP, pela rubrica de hora extra (50% ou 100%).
//
// Sem banco: o servidor está em `horasExtrasServidor.ts`.

/** A origem do lançamento na competência (`Dp2Evento.origem`, até 10 caracteres). */
export const ORIGEM_DA_HORA_EXTRA = "HORA_EXTRA";

/**
 * O papel da rubrica da hora extra: domingo e feriado, e o adicional
 * informado de 100% ou mais, vão na hora extra de 100%; o resto, na de 50%.
 * O percentual da convenção da empresa (`Dp2Convencao.he50`/`he100`) é o que
 * o cálculo aplica a cada uma.
 */
export function papelDaHoraExtra(diaDoTipo: string, adicional: number | null): "HE50" | "HE100" {
  if (diaDoTipo === "DOMINGO" || diaDoTipo === "FERIADO") return "HE100";
  if (adicional !== null && adicional >= 100) return "HE100";
  return "HE50";
}

/** A competência mensal ("AAAA-MM") do dia da hora extra (data de calendário, em UTC). */
export function mesDaHoraExtra(data: Date): { ano: number; mes: number } {
  return { ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1 };
}

export type SituacaoDoLancamento =
  | { lancada: true; competenciaId: string }
  | { lancada: false; motivo: "SEM_HORAS" | "SEM_CONTRATO" | "SEM_EMPRESA" | "SEM_COMPETENCIA" | "COMPETENCIA_FECHADA" | "JA_LANCADA" | "NAO_APROVADA" };

/** O que dizer na tela quando a hora extra aprovada ainda não entrou na folha. */
export function textoDaEspera(motivo: Exclude<SituacaoDoLancamento, { lancada: true }>["motivo"], ano: number, mes: number): string {
  const comp = `${String(mes).padStart(2, "0")}/${ano}`;
  switch (motivo) {
    case "SEM_COMPETENCIA":
      return `Entra na folha quando a competência de ${comp} for aberta em DP › Competência do mês.`;
    case "COMPETENCIA_FECHADA":
      return `A folha de ${comp} está fechada: reabra a competência para a hora extra entrar.`;
    case "SEM_CONTRATO":
      return "A pessoa não tem contrato no DP: cadastre em DP › Colaboradores para a hora extra entrar na folha.";
    case "SEM_EMPRESA":
      return "A pessoa não está em nenhuma empresa.";
    case "SEM_HORAS":
      return "O lançamento não tem horas extras.";
    case "JA_LANCADA":
      return "Já está na folha.";
    case "NAO_APROVADA":
      return "Só a hora extra aprovada entra na folha.";
  }
}
