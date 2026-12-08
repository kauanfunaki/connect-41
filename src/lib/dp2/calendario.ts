// Dias úteis e de descanso do mês, para o DSR sobre horas extras (11/11/2026).
//
// Descanso = domingos e feriados nacionais (Lei 605/1949). Sábado conta como
// dia útil, que é a regra para o DSR. Feriados estaduais e municipais entram
// por `extras` ("AAAA-MM-DD"), quando o escritório tiver.
//
// Puro, sem banco.

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em UTC. */
export function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Feriados nacionais do ano ("AAAA-MM-DD"), com a Sexta-feira Santa. */
export function feriadosNacionais(ano: number): string[] {
  const fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((md) => `${ano}-${md}`);
  const sexta = pascoa(ano);
  sexta.setUTCDate(sexta.getUTCDate() - 2);
  return [...fixos, iso(sexta)].sort();
}

export type DiasDoMes = { diasUteis: number; diasDeDescanso: number; feriados: string[] };

/**
 * Os dias úteis e de descanso do mês. Com `sabadoDescanso` (parâmetro da
 * empresa que não trabalha no sábado, funcionalidade-758), o sábado conta como
 * descanso no DSR e sai dos dias úteis (também do vale-transporte).
 *
 * `descansoDaJornada` (02/12/2026, FUN-968): os dias de segunda a sexta em que
 * a empresa não trabalha, pela jornada do cadastro (0 = domingo, como
 * `getUTCDay`). Entram como descanso do mesmo jeito que o sábado do parâmetro;
 * vazio é a conta de sempre.
 */
export function diasDoMes(
  ano: number,
  mes: number,
  extras: readonly string[] = [],
  opcoes: OpcoesDoCalendario = {}
): DiasDoMes {
  const feriados = new Set([...feriadosNacionais(ano), ...extras]);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  let diasUteis = 0;
  let diasDeDescanso = 0;
  const doMes: string[] = [];
  for (let dia = 1; dia <= ultimo; dia++) {
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    const chave = iso(d);
    if (!ehDiaUtil(d, feriados, opcoes)) {
      diasDeDescanso++;
      if (feriados.has(chave) && d.getUTCDay() !== 0) doMes.push(chave);
    } else {
      diasUteis++;
    }
  }
  return { diasUteis, diasDeDescanso, feriados: doMes };
}

export type OpcoesDoCalendario = { sabadoDescanso?: boolean; descansoDaJornada?: readonly number[] };

const NOMES_DO_DESCANSO = ["segundas", "terças", "quartas", "quintas", "sextas", "sábados"];

/**
 * Quais dias entram no descanso do DSR, para a memória: "domingos e feriados"
 * ou, com o sábado (parâmetro da empresa) ou folga da jornada, "domingos,
 * sábados e feriados" (08/12/2026, FUN-758).
 */
export function descricaoDoDescanso(opcoes: OpcoesDoCalendario = {}): string {
  const dias = new Set<number>(opcoes.descansoDaJornada ?? []);
  if (opcoes.sabadoDescanso) dias.add(6);
  const extras = [...dias].filter((d) => d >= 1 && d <= 6).sort((a, b) => a - b).map((d) => NOMES_DO_DESCANSO[d - 1]);
  return ["domingos", ...extras].join(", ") + " e feriados";
}

function ehDiaUtil(d: Date, feriados: ReadonlySet<string>, opcoes: OpcoesDoCalendario): boolean {
  const semana = d.getUTCDay();
  return !(semana === 0 || feriados.has(iso(d)) || (opcoes.sabadoDescanso && semana === 6) || (opcoes.descansoDaJornada ?? []).includes(semana));
}

/** Os dias úteis do mês ("AAAA-MM-DD"), pela mesma regra de diasDoMes (MEL-1106, vale-transporte pelo calendário). */
export function listaDeDiasUteis(ano: number, mes: number, extras: readonly string[] = [], opcoes: OpcoesDoCalendario = {}): string[] {
  const feriados = new Set([...feriadosNacionais(ano), ...extras]);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const lista: string[] = [];
  for (let dia = 1; dia <= ultimo; dia++) {
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    if (ehDiaUtil(d, feriados, opcoes)) lista.push(iso(d));
  }
  return lista;
}
