// As ausências da pessoa que a sequência da Academia perdoa (Notion 07/12,
// ponto 15, FUN-1192). Puro, sem banco: o servidor (./servidor.ts) lê a ficha
// em Pessoas ligada à conta (`Person.linkedUserId`) e passa os registros.
//
// Fontes — só o que o Connect já sabe, nada novo a preencher:
//   - férias do DP antigo (`Vacation`), aprovadas, programadas, em gozo ou
//     concluídas: do início até a véspera do retorno (ou pelos dias);
//   - férias do DP 2 (`Dp2Ferias`): do início do gozo pelos dias de gozo;
//   - afastamentos (`Absence`): atestado, licença e afastamento que não foram
//     reprovados; a falta só quando aprovada (a falta abonada). O afastamento
//     sem retorno vale até hoje;
//   - a folga da escala (`ScheduleEntry.dayOff`), fora a cancelada.

import { somarDias } from "@/lib/datas/calendario";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Teto de um período, para um registro torto não virar anos de folga. */
export const MAXIMO_DE_DIAS_POR_AUSENCIA = 400;

export type Periodo = { inicio: string; fim: string };

/** Os dias de todos os períodos, num Set "AAAA-MM-DD". */
export function diasDasAusencias(periodos: Iterable<Periodo>): Set<string> {
  const dias = new Set<string>();
  for (const p of periodos) {
    let n = 0;
    for (let d = p.inicio; d <= p.fim && n < MAXIMO_DE_DIAS_POR_AUSENCIA; d = somarDias(d, 1), n++) dias.add(d);
  }
  return dias;
}

/** Período a partir do início e de N dias corridos (N ≥ 1). */
function pelosDias(inicio: string, dias: number): Periodo {
  return { inicio, fim: somarDias(inicio, Math.max(1, Math.floor(dias)) - 1) };
}

const FERIAS_QUE_VALEM = new Set(["APROVADA", "PROGRAMADA", "EM_GOZO", "CONCLUIDA"]);

export function periodoDasFerias(v: { startDate: Date | null; returnDate: Date | null; days: number; status: string }): Periodo | null {
  if (!v.startDate || !FERIAS_QUE_VALEM.has(v.status)) return null;
  const inicio = iso(v.startDate);
  if (v.returnDate) {
    const fim = somarDias(iso(v.returnDate), -1);
    return fim >= inicio ? { inicio, fim } : null;
  }
  return pelosDias(inicio, v.days);
}

export function periodoDasFeriasDoDp2(f: { inicioGozo: Date; diasGozo: number }): Periodo | null {
  return f.diasGozo > 0 ? pelosDias(iso(f.inicioGozo), f.diasGozo) : null;
}

export function periodoDoAfastamento(
  a: { type: string; status: string; startDate: Date; returnDate: Date | null; lostDays: number | null },
  hoje: string,
): Periodo | null {
  if (a.type === "RETORNO" || a.status === "REPROVADO") return null;
  // A falta só conta abonada; lançada ou em análise ainda é falta.
  if (a.type === "FALTA" && a.status !== "APROVADO") return null;
  const inicio = iso(a.startDate);
  if (a.returnDate) {
    const fim = somarDias(iso(a.returnDate), -1);
    return { inicio, fim: fim >= inicio ? fim : inicio };
  }
  if (a.lostDays && a.lostDays > 0) return pelosDias(inicio, a.lostDays);
  // Afastado sem data de retorno: até hoje.
  if (a.status === "AFASTADO" || a.type === "AFASTAMENTO" || a.type === "LICENCA") return { inicio, fim: hoje >= inicio ? hoje : inicio };
  return { inicio, fim: inicio };
}

export function periodoDaFolgaDaEscala(e: { date: Date; dayOff: boolean; status: string }): Periodo | null {
  if (!e.dayOff || e.status === "CANCELADA") return null;
  const dia = iso(e.date);
  return { inicio: dia, fim: dia };
}

/** Os registros da ficha da pessoa, como o servidor lê (./servidor.ts, `ausenciasDaSequencia`). */
export type RegistrosDeAusencia = {
  ferias: Parameters<typeof periodoDasFerias>[0][];
  feriasDoDp2: Parameters<typeof periodoDasFeriasDoDp2>[0][];
  afastamentos: Parameters<typeof periodoDoAfastamento>[0][];
  folgas: Parameters<typeof periodoDaFolgaDaEscala>[0][];
};

/**
 * Os dias ausentes a partir dos registros de agora. A sequência não guarda
 * nada no banco: é refeita a cada leitura com os registros do momento. Por
 * isso o registro feito DEPOIS do dia (o atestado lançado três dias depois, a
 * falta abonada só na semana seguinte, a folga marcada na escala
 * retroativamente) conserta a sequência, o recorde ("maior") e as conquistas
 * de sequência já na leitura seguinte (Notion 07/12, ponto 19.12, FUN-1192).
 */
export function ausenciasDosRegistros(r: RegistrosDeAusencia, hoje: string): Set<string> {
  return diasDasAusencias(
    [
      ...r.ferias.map(periodoDasFerias),
      ...r.feriasDoDp2.map(periodoDasFeriasDoDp2),
      ...r.afastamentos.map((a) => periodoDoAfastamento(a, hoje)),
      ...r.folgas.map(periodoDaFolgaDaEscala),
    ].filter((p): p is Periodo => p !== null),
  );
}
