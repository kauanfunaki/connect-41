// As ausências da pessoa que a sequência da Academia perdoa (Notion 07/12,
// ponto 15, FUN-1192). Puro, sem banco: o servidor (./servidor.ts) lê a ficha
// em Pessoas ligada à conta (`Person.linkedUserId`) e passa os registros.
//
// Fontes — só o que o Connect já sabe, nada novo a preencher:
//   - férias do DP (`Dp2Ferias`): do início do gozo pelos dias de gozo;
//   - afastamentos do DP (os S-2230 de DP › eSocial, `afastamentosDoDp`): do
//     início ao fim informado; sem fim, até hoje;
//   - a folga da escala (`ScheduleEntry.dayOff`), fora a cancelada;
//   - os atestados e as faltas abonadas lançados em DP › Colaboradores ›
//     Atestados e faltas (`Dp2Ausencia`, 08/12/2026, decisão do Kauan: "é
//     feito dentro do DP"). A falta injustificada não perdoa.
//
// Desde o DP único (MIG-1173, etapa 5) não há mais as férias e os
// afastamentos do DP atual (`vacations`, `absences`).

import { somarDias } from "@/lib/datas/calendario";
import type { AfastamentoDoDp } from "@/lib/dp/ciclo";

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

export function periodoDasFeriasDoDp2(f: { inicioGozo: Date; diasGozo: number }): Periodo | null {
  return f.diasGozo > 0 ? pelosDias(iso(f.inicioGozo), f.diasGozo) : null;
}

/** O afastamento do DP (S-2230): do início ao fim informado (o último dia afastado); sem fim, até hoje. */
export function periodoDoAfastamento(a: Pick<AfastamentoDoDp, "inicio" | "fim">, hoje: string): Periodo {
  const fim = a.fim ?? hoje;
  return { inicio: a.inicio, fim: fim >= a.inicio ? fim : a.inicio };
}

export function periodoDaFolgaDaEscala(e: { date: Date; dayOff: boolean; status: string }): Periodo | null {
  if (!e.dayOff || e.status === "CANCELADA") return null;
  const dia = iso(e.date);
  return { inicio: dia, fim: dia };
}

/** Os registros da ficha da pessoa, como o servidor lê (./servidor.ts, `ausenciasDaSequencia`). */
export type RegistrosDeAusencia = {
  feriasDoDp2: Parameters<typeof periodoDasFeriasDoDp2>[0][];
  afastamentos: Parameters<typeof periodoDoAfastamento>[0][];
  folgas: Parameters<typeof periodoDaFolgaDaEscala>[0][];
  /**
   * Os atestados e as faltas abonadas do DP, já como períodos
   * (`ausenciasDoDpDasPessoas`, src/lib/dp2/ausenciasServidor.ts — a falta
   * injustificada fica de fora lá).
   */
  atestadosEFaltasAbonadas?: Periodo[];
};

/**
 * Os dias ausentes a partir dos registros de agora. A sequência não guarda
 * nada no banco: é refeita a cada leitura com os registros do momento. Por
 * isso o registro feito DEPOIS do dia (o atestado ou a falta abonada lançados
 * no DP três dias depois, o afastamento, as férias gravadas depois, a folga
 * marcada na escala retroativamente) conserta a sequência, o recorde ("maior") e as conquistas
 * de sequência já na leitura seguinte (Notion 07/12, ponto 19.12, FUN-1192).
 */
export function ausenciasDosRegistros(r: RegistrosDeAusencia, hoje: string): Set<string> {
  return diasDasAusencias(
    [
      ...r.feriasDoDp2.map(periodoDasFeriasDoDp2),
      ...r.afastamentos.map((a) => periodoDoAfastamento(a, hoje)),
      ...r.folgas.map(periodoDaFolgaDaEscala),
      ...(r.atestadosEFaltasAbonadas ?? []),
    ].filter((p): p is Periodo => p !== null),
  );
}
