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

// ─── A situação escolhida à mão na ficha (08/12/2026, BUG-1273) ─────────────
//
// A ficha da pessoa (Pessoas › Horas extras) oferecia todas as situações a
// qualquer linha: dava para marcar "Enviado para folha" sem lançar nada (a
// hora extra nunca entrava, porque a rotina só procura as aprovadas) e para
// tirar da folha uma hora extra já lançada sem apagar o lançamento (a hora
// reprovada era paga). Agora:
// - "Enviado para folha" não se escolhe: é a marca do lançamento, que só a
//   aprovação (ou a abertura da competência) grava;
// - sair de "Enviado para folha" (ou de "Aprovado") para uma situação fora da
//   folha tira o lançamento junto, na mesma gravação — e só se a competência
//   não estiver fechada. Com a competência fechada, recusa: o que foi pago
//   fica, e o DP reabre a competência para tirar. Tirar junto é mais seguro
//   do que só travar: travado, o DP apagaria o lançamento na competência e a
//   hora extra ficaria "Enviada" sem lançamento.

type SituacaoDaHoraExtra = "LANCADO" | "PENDENTE_APROVACAO" | "APROVADO" | "REPROVADO" | "ENVIADO_FOLHA";

/** As situações que o seletor da ficha oferece: a atual e as que dá para escolher dela. */
export function situacoesDaFicha(atual: SituacaoDaHoraExtra): SituacaoDaHoraExtra[] {
  if (atual === "ENVIADO_FOLHA") return ["ENVIADO_FOLHA", "LANCADO", "PENDENTE_APROVACAO", "REPROVADO"];
  return ["LANCADO", "PENDENTE_APROVACAO", "APROVADO", "REPROVADO"];
}

/** Por que a troca de situação na ficha é recusada (null: pode). */
export function recusaDaTrocaNaFicha(atual: SituacaoDaHoraExtra, nova: SituacaoDaHoraExtra): string | null {
  if (nova === atual) return null;
  if (nova === "ENVIADO_FOLHA") return "“Enviado para folha” não se escolhe: aprove a hora extra, e ela vai para a folha quando a competência do mês estiver aberta.";
  if (atual === "ENVIADO_FOLHA" && nova === "APROVADO") return "A hora extra já está na folha.";
  return null;
}

/** Se a troca tira a hora extra da folha (apaga o lançamento da competência). */
export function trocaTiraDaFolha(atual: SituacaoDaHoraExtra, nova: SituacaoDaHoraExtra): boolean {
  return nova !== atual && (atual === "ENVIADO_FOLHA" || atual === "APROVADO") && nova !== "APROVADO" && nova !== "ENVIADO_FOLHA";
}

/** O texto da recusa quando o lançamento está numa competência fechada. */
export function textoDaFolhaFechada(acao: "trocar" | "remover", ano: number, mes: number): string {
  const comp = `${String(mes).padStart(2, "0")}/${ano}`;
  return acao === "trocar"
    ? `A hora extra está na folha de ${comp}, que está fechada: reabra a competência para tirá-la da folha.`
    : `A hora extra está na folha de ${comp}, que está fechada: reabra a competência para remover.`;
}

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
