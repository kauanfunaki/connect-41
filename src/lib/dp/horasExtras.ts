// A hora extra aprovada vira lançamento na competência (07/12/2026, MIG-1173,
// etapa 3 do DP único, decisão 3). A tela de Horas extras é a aprovação; o
// cálculo é o da folha do DP, pela rubrica de hora extra.
//
// O percentual vem do sindicato (08/12/2026, decisão do Kauan: "depende do
// sindicato do funcionário, pode ser 50, 75, 100. É volátil"): da convenção
// coletiva da empresa do colaborador no DP (`Dp2EmpresaConfig.convencaoId`,
// onde o DP guarda o sindicato), pelo tipo de dia — dia útil, sábado, domingo
// e feriado — e, se a convenção diz, com outro percentual a partir de N horas
// no dia. Sem convenção, a hora extra não entra: nada de chutar 50 ou 100.
//
// Sem banco: o servidor está em `horasExtrasServidor.ts`.

import { papelDaHoraExtraFixa, type PapelDaRubrica } from "@/lib/dp2/rubricas";

/** A origem do lançamento na competência (`Dp2Evento.origem`, até 10 caracteres). */
export const ORIGEM_DA_HORA_EXTRA = "HORA_EXTRA";

/** Os percentuais de hora extra da convenção (`Dp2Convencao`), em número. */
export type PercentuaisDaConvencao = {
  /** Dia útil. */
  he50: number;
  /** Domingo (e feriado, sem `heFeriado`). */
  he100: number;
  /** Nulo: o do dia útil. */
  heSabado: number | null;
  /** Nulo: o do domingo. */
  heFeriado: number | null;
  /** A partir de quantas horas no dia (dia útil e sábado) vale `heExcedente`. Nulos: não muda. */
  heExcedenteHoras: number | null;
  heExcedente: number | null;
};

export type DiaDaHoraExtra = "UTIL" | "SABADO" | "DOMINGO" | "FERIADO";

export const NOME_DO_DIA: Record<DiaDaHoraExtra, string> = { UTIL: "dia útil", SABADO: "sábado", DOMINGO: "domingo", FERIADO: "feriado" };

/**
 * O tipo de dia da hora extra: o feriado e o domingo como o DP marcou no
 * lançamento; o sábado pela data (o lançamento não tem "sábado"). O resto —
 * dia útil, folga, noturno — é dia útil, como era antes da convenção.
 */
export function diaDaHoraExtra(tipoDoDia: string, data: Date): DiaDaHoraExtra {
  if (tipoDoDia === "FERIADO") return "FERIADO";
  if (tipoDoDia === "DOMINGO") return "DOMINGO";
  return data.getUTCDay() === 6 ? "SABADO" : "UTIL";
}

const h2 = (n: number) => Math.round(n * 100) / 100;

/**
 * As horas e o percentual de cada parte: uma só, ou duas quando a convenção
 * muda o percentual a partir de N horas no dia útil ou no sábado.
 */
export function partesDaHoraExtra(c: PercentuaisDaConvencao, dia: DiaDaHoraExtra, horas: number): { percentual: number; horas: number }[] {
  const base =
    dia === "FERIADO" ? (c.heFeriado ?? c.he100) : dia === "DOMINGO" ? c.he100 : dia === "SABADO" ? (c.heSabado ?? c.he50) : c.he50;
  const limite = c.heExcedenteHoras;
  if ((dia === "UTIL" || dia === "SABADO") && limite !== null && limite > 0 && c.heExcedente !== null && c.heExcedente !== base && horas > limite) {
    return [
      { percentual: base, horas: h2(limite) },
      { percentual: c.heExcedente, horas: h2(horas - limite) },
    ];
  }
  return [{ percentual: base, horas: h2(horas) }];
}

/**
 * A rubrica do percentual: a HE50 e a HE100 do catálogo quando pagam
 * exatamente isso (o motor aplica a elas o dia útil e o domingo da convenção
 * da empresa, a mesma daqui); senão, a de percentual fixo ("HE_75").
 */
export function papelDaRubricaDeHoraExtra(percentual: number, c: Pick<PercentuaisDaConvencao, "he50" | "he100">): PapelDaRubrica {
  if (percentual === 50 && c.he50 === 50) return "HE50";
  if (percentual === 100 && c.he100 === 100) return "HE100";
  return papelDaHoraExtraFixa(percentual);
}

/** A competência mensal ("AAAA-MM") do dia da hora extra (data de calendário, em UTC). */
export function mesDaHoraExtra(data: Date): { ano: number; mes: number } {
  return { ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1 };
}

export type SituacaoDoLancamento =
  | { lancada: true; competenciaId: string }
  | { lancada: false; motivo: "SEM_HORAS" | "SEM_CONTRATO" | "SEM_EMPRESA" | "SEM_CONVENCAO" | "RUBRICA_INATIVA" | "SEM_COMPETENCIA" | "COMPETENCIA_FECHADA" | "JA_LANCADA" | "NAO_APROVADA" };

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
    case "SEM_CONVENCAO":
      return "A empresa não tem convenção coletiva no DP, e o percentual da hora extra vem do sindicato: escolha a convenção em DP › Configuração da empresa para a hora extra entrar na folha.";
    case "RUBRICA_INATIVA":
      return "A rubrica de hora extra deste percentual está inativa: reative em DP › Rubricas para a hora extra entrar na folha.";
    case "SEM_HORAS":
      return "O lançamento não tem horas extras.";
    case "JA_LANCADA":
      return "Já está na folha.";
    case "NAO_APROVADA":
      return "Só a hora extra aprovada entra na folha.";
  }
}
