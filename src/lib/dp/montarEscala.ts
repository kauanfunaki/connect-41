// Montar a escala de trabalho (09/12/2026, MEL-1280, escolhas S1 e S2 da
// página de opções do DP). Antes a escala era montada um dia por vez, na ficha
// de cada pessoa, com o "Turno" do cadastro antigo (WorkShift). Agora a tela
// de Escalas monta de uma vez: os colaboradores, o período, os dias da semana,
// o Horário de trabalho da Configuração da empresa (Dp2Horario, o mesmo do
// contrato), as folgas e os feriados.
//
// O horário vai gravado pelas horas (`ScheduleEntry.startTime`/`endTime`, que
// a tabela já tinha): não há coluna para o id do Dp2Horario, e a tela acha o
// nome do horário pela empresa e pelas horas.
//
// Sem banco: a gravação está em src/app/(app)/escalas/actions.ts.

import { diaDaSemana, diasNoMes, lerIso, paraIso, somarDias, somarMeses, type Atalho } from "@/lib/datas/calendario";

/** Segunda a domingo, na ordem do `Dp2Horario.dias` ("1111100" = segunda a sexta). */
export const DIAS_DA_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"] as const;

/** O teto do período montado de uma vez: um trimestre. */
export const MAX_DIAS_DA_ESCALA = 93;

/** O teto de pessoas numa montagem. */
export const MAX_PESSOAS_DA_ESCALA = 200;

/** Os dias que o horário trabalha, de segunda a domingo. Sem horário: segunda a sexta. */
export function diasDoHorario(dias: string | null | undefined): boolean[] {
  const texto = dias && dias.length === 7 ? dias : "1111100";
  return Array.from(texto, (c) => c === "1");
}

/** "08:00–17:00", ou vazio sem as duas horas. */
export function textoDoHorario(entrada: string | null | undefined, saida: string | null | undefined): string {
  return entrada && saida ? `${entrada}–${saida}` : "";
}

export type NoFeriado = "folga" | "trabalha";

export type DiaMontado = { data: string; folga: boolean; feriado: boolean };

/**
 * Os dias que a montagem grava, de `de` a `ate` ("AAAA-MM-DD"):
 * - dia da semana marcado: dia de trabalho; no feriado do calendário, folga
 *   marcada como feriado (`noFeriado: "folga"`) ou trabalho marcado como
 *   feriado (`"trabalha"`);
 * - dia da semana desmarcado: folga, se `lancarFolgas`; senão, nada.
 */
export function diasDaEscala(p: {
  de: string;
  ate: string;
  dias: readonly boolean[];
  feriados: ReadonlySet<string>;
  lancarFolgas: boolean;
  noFeriado: NoFeriado;
}): DiaMontado[] {
  if (!lerIso(p.de) || !lerIso(p.ate) || p.de > p.ate) return [];
  const out: DiaMontado[] = [];
  for (let d = p.de, n = 0; d <= p.ate && n < MAX_DIAS_DA_ESCALA; d = somarDias(d, 1), n++) {
    const trabalha = p.dias[diaDaSemana(d)] === true;
    const feriado = p.feriados.has(d);
    if (trabalha) out.push({ data: d, folga: feriado && p.noFeriado === "folga", feriado });
    else if (p.lancarFolgas) out.push({ data: d, folga: true, feriado });
  }
  return out;
}

/** Quantos dias tem o período (contando as pontas), ou 0 se não vale. */
export function diasNoPeriodo(de: string, ate: string): number {
  const a = lerIso(de), b = lerIso(ate);
  if (!a || !b || de > ate) return 0;
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86_400_000) + 1;
}

/** O período que a tela de Escalas abre: hoje e os 29 dias seguintes. */
export function periodoPadraoDaEscala(hoje: string): { de: string; ate: string } {
  return { de: hoje, ate: somarDias(hoje, 29) };
}

/** Os atalhos da pílula de período da escala, que olha para a frente. */
export function atalhosDaEscala(hoje: string): Atalho[] {
  const d = lerIso(hoje);
  if (!d) return [];
  const proximo = somarMeses(d.ano, d.mes, 1);
  const padrao = periodoPadraoDaEscala(hoje);
  return [
    { rotulo: "Próximos 7 dias", de: hoje, ate: somarDias(hoje, 6) },
    { rotulo: "Próximos 30 dias", de: padrao.de, ate: padrao.ate },
    { rotulo: "Este mês", de: paraIso({ ano: d.ano, mes: d.mes, dia: 1 }), ate: paraIso({ ano: d.ano, mes: d.mes, dia: diasNoMes(d.ano, d.mes) }) },
    { rotulo: "Próximo mês", de: paraIso({ ...proximo, dia: 1 }), ate: paraIso({ ...proximo, dia: diasNoMes(proximo.ano, proximo.mes) }) },
    { rotulo: "Últimos 30 dias", de: somarDias(hoje, -29), ate: hoje },
  ];
}

export type HorarioConhecido = { nome: string; entrada: string; saida: string };

/**
 * O horário do dia na lista: "Folga"; o Horário de trabalho da empresa pelas
 * horas gravadas ("Comercial · 08:00–17:00"), ou só as horas se nenhum bate;
 * o turno do cadastro antigo nos dias gravados antes de 09/12/2026.
 */
export function horarioDoDia(
  dia: { dayOff: boolean; startTime: string | null; endTime: string | null; shift?: { name: string } | null },
  horarios: readonly HorarioConhecido[],
): string {
  if (dia.dayOff) return "Folga";
  const horas = textoDoHorario(dia.startTime, dia.endTime);
  if (horas) {
    const h = horarios.find((x) => x.entrada === dia.startTime && x.saida === dia.endTime);
    return h ? `${h.nome} · ${horas}` : horas;
  }
  return dia.shift?.name ?? "Sem horário definido";
}
