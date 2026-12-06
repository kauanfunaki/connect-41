// O gatilho por data do quadro (06/12/2026, MEL-1137, alternativa A da
// Abertura automática): "Fulano faz a conciliação bancária todo dia 10". Até
// aqui o gatilho do quadro só abria tarefa quando algo acontecia num módulo
// (o evento); agora também numa data que se repete.
//
// O que a regra cobre:
// - todo mês, num dia do mês (1 a 31), com o que fazer quando cai em fim de
//   semana ou feriado (adiar para o dia útil seguinte, antecipar para o
//   anterior ou manter);
// - todo mês, no N-ésimo dia útil ("folha até o 5º dia útil");
// - todo mês, no último dia útil ("fechar o caixa");
// - toda semana, num dia da semana, com o mesmo ajuste de feriado.
//
// Dia que o mês não tem (31 em fevereiro) vira o último dia do mês. O dia útil
// é de segunda a sexta, fora os feriados do escritório (`feriadosDoEscritorio`,
// os nacionais mais os cadastrados).
//
// Regra pura, sem banco: vale no servidor (o motor e a gravação) e no navegador
// (o "Próximas: …" do formulário).

import { diaDaSemana, diasNoMes, lerIso, paraIso, somarDias, somarMeses } from "@/lib/datas/calendario";

/** O "evento" gravado no gatilho por data: fica fora do catálogo de eventos dos módulos. */
export const EVENTO_POR_DATA = "data.agendada";

/** O tipo da origem gravado no disparo: a data da ocorrência, uma tarefa por data. */
export const ORIGEM_DA_DATA = "DataDoGatilho";

export type AjusteDoDia = "ADIA" | "ANTECIPA" | "MANTEM";

export type RegraDaData =
  | { frequencia: "MENSAL"; regra: "DIA_DO_MES"; dia: number; ajuste: AjusteDoDia }
  | { frequencia: "MENSAL"; regra: "DIA_UTIL"; dia: number }
  | { frequencia: "MENSAL"; regra: "ULTIMO_DIA_UTIL" }
  | { frequencia: "SEMANAL"; diaDaSemana: number; ajuste: AjusteDoDia };

/** Até que dia útil o "N-ésimo dia útil" vai: o mês tem pelo menos 19. */
export const MAIOR_DIA_UTIL = 19;

export const ROTULO_DO_AJUSTE: Record<AjusteDoDia, string> = {
  ADIA: "Adia para o dia útil seguinte",
  ANTECIPA: "Antecipa para o dia útil anterior",
  MANTEM: "Mantém no dia",
};

/** 0 = segunda … 6 = domingo, como `diaDaSemana`. */
export const NOMES_DOS_DIAS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"] as const;
const DIAS_CURTOS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"] as const;

export type Leitura<T> = { ok: true; dados: T } | { ok: false; erro: string };

function inteiro(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN;
  return Number.isInteger(n) ? n : null;
}

function ajuste(v: unknown): AjusteDoDia {
  return v === "ANTECIPA" || v === "MANTEM" ? v : "ADIA";
}

/** Lê a regra que veio da tela ou do banco; o erro diz o que falta, na voz da tela. */
export function lerRegraDaData(v: unknown): Leitura<RegraDaData> {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  if (o.frequencia === "SEMANAL") {
    const d = inteiro(o.diaDaSemana);
    if (d === null || d < 0 || d > 6) return { ok: false, erro: "Escolha o dia da semana." };
    return { ok: true, dados: { frequencia: "SEMANAL", diaDaSemana: d, ajuste: ajuste(o.ajuste) } };
  }
  if (o.frequencia !== "MENSAL") return { ok: false, erro: "Escolha se repete todo mês ou toda semana." };
  if (o.regra === "ULTIMO_DIA_UTIL") return { ok: true, dados: { frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" } };
  const dia = inteiro(o.dia);
  if (o.regra === "DIA_UTIL") {
    if (dia === null || dia < 1 || dia > MAIOR_DIA_UTIL) return { ok: false, erro: `O dia útil vai de 1 a ${MAIOR_DIA_UTIL}.` };
    return { ok: true, dados: { frequencia: "MENSAL", regra: "DIA_UTIL", dia } };
  }
  if (dia === null || dia < 1 || dia > 31) return { ok: false, erro: "O dia do mês vai de 1 a 31." };
  return { ok: true, dados: { frequencia: "MENSAL", regra: "DIA_DO_MES", dia, ajuste: ajuste(o.ajuste) } };
}

export function ehDiaUtil(iso: string, feriados: ReadonlySet<string>): boolean {
  return diaDaSemana(iso) < 5 && !feriados.has(iso);
}

function ajustar(iso: string, a: AjusteDoDia, feriados: ReadonlySet<string>): string {
  if (a === "MANTEM") return iso;
  let d = iso;
  // Um mês não tem mais de dez dias seguidos sem dia útil; o teto só protege o laço.
  for (let i = 0; i < 15 && !ehDiaUtil(d, feriados); i++) d = somarDias(d, a === "ADIA" ? 1 : -1);
  return d;
}

/** A data da regra mensal num mês (1 a 12). */
export function dataNoMes(regra: Extract<RegraDaData, { frequencia: "MENSAL" }>, ano: number, mes: number, feriados: ReadonlySet<string>): string {
  const ultimo = diasNoMes(ano, mes);
  if (regra.regra === "DIA_DO_MES") return ajustar(paraIso({ ano, mes, dia: Math.min(regra.dia, ultimo) }), regra.ajuste, feriados);
  const uteis: string[] = [];
  for (let dia = 1; dia <= ultimo; dia++) {
    const iso = paraIso({ ano, mes, dia });
    if (ehDiaUtil(iso, feriados)) uteis.push(iso);
  }
  if (uteis.length === 0) return paraIso({ ano, mes, dia: ultimo });
  if (regra.regra === "ULTIMO_DIA_UTIL") return uteis[uteis.length - 1];
  return uteis[Math.min(regra.dia, uteis.length) - 1];
}

/** A segunda-feira da semana da data. */
function segundaDaSemana(iso: string): string {
  return somarDias(iso, -diaDaSemana(iso));
}

/** As ocorrências da regra em volta da data: dois períodos antes e dois depois, em ordem. */
function ocorrenciasEmVolta(regra: RegraDaData, iso: string, feriados: ReadonlySet<string>, periodosDepois = 2): string[] {
  const datas: string[] = [];
  if (regra.frequencia === "SEMANAL") {
    const segunda = segundaDaSemana(iso);
    for (let s = -2; s <= periodosDepois; s++) datas.push(ajustar(somarDias(segunda, s * 7 + regra.diaDaSemana), regra.ajuste, feriados));
  } else {
    const d = lerIso(iso);
    if (!d) return [];
    for (let m = -2; m <= periodosDepois; m++) {
      const { ano, mes } = somarMeses(d.ano, d.mes, m);
      datas.push(dataNoMes(regra, ano, mes, feriados));
    }
  }
  return [...new Set(datas)].sort();
}

/**
 * A ocorrência que o motor abre hoje: a mais recente que já chegou (até hoje)
 * e que caiu depois de o gatilho ser ligado. Um dia sem passada do agendador
 * não perde a tarefa — ela abre na passada seguinte —, e ligar o gatilho não
 * despeja no quadro as datas que já tinham passado. Datas em "AAAA-MM-DD", no
 * dia de Brasília.
 */
export function ocorrenciaDevida(regra: RegraDaData, hoje: string, ligadoEm: string, feriados: ReadonlySet<string>): string | null {
  // Um período depois também: a do mês que vem, antecipada, pode cair ainda neste.
  const passadas = ocorrenciasEmVolta(regra, hoje, feriados, 1).filter((d) => d <= hoje);
  const ultima = passadas[passadas.length - 1];
  return ultima && ultima >= ligadoEm ? ultima : null;
}

/** As próximas datas a partir de hoje (hoje incluído), para a tela conferir antes de gravar. */
export function proximasDatas(regra: RegraDaData, hoje: string, feriados: ReadonlySet<string>, quantas = 2): string[] {
  const futuras: string[] = [];
  let base = hoje;
  for (let volta = 0; volta < 6 && futuras.length < quantas; volta++) {
    for (const d of ocorrenciasEmVolta(regra, base, feriados)) if (d >= hoje && !futuras.includes(d)) futuras.push(d);
    futuras.sort();
    base = regra.frequencia === "SEMANAL" ? somarDias(base, 21) : somarDias(base, 92);
  }
  return futuras.slice(0, quantas);
}

/** "10/12 (qua)". */
export function dataCurta(iso: string): string {
  const d = lerIso(iso);
  if (!d) return iso;
  return `${String(d.dia).padStart(2, "0")}/${String(d.mes).padStart(2, "0")} (${DIAS_CURTOS[diaDaSemana(iso)]})`;
}

/** A primeira parte da linha do gatilho: "Todo dia 10", "Todo 5º dia útil", "Toda segunda". */
export function quandoDaRegra(regra: RegraDaData): string {
  if (regra.frequencia === "SEMANAL") {
    const nome = NOMES_DOS_DIAS[regra.diaDaSemana];
    return regra.diaDaSemana >= 5 ? `Todo ${nome}` : `Toda ${nome}`;
  }
  if (regra.regra === "ULTIMO_DIA_UTIL") return "Todo último dia útil do mês";
  if (regra.regra === "DIA_UTIL") return `Todo ${regra.dia}º dia útil do mês`;
  return `Todo dia ${regra.dia}`;
}

/** O ajuste em minúsculas, para a linha de baixo: "adia para o dia útil". Nulo quando não se aplica. */
export function ajusteDaRegra(regra: RegraDaData): string | null {
  if (regra.frequencia === "MENSAL" && regra.regra !== "DIA_DO_MES") return null;
  if (regra.ajuste === "ADIA") return "adia para o dia útil";
  if (regra.ajuste === "ANTECIPA") return "antecipa para o dia útil";
  return "mantém no fim de semana ou feriado";
}

export type NovoGatilhoPorData = {
  regra: RegraDaData;
  titulo: string;
  modeloId: string | null;
  stageId: string | null;
  responsavelId: string | null;
};

/** O gatilho por data que veio da tela: a regra, o título (obrigatório) e o resto opcional. */
export function lerNovoGatilhoPorData(v: unknown): Leitura<NovoGatilhoPorData> {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const regra = lerRegraDaData(o.regra);
  if (!regra.ok) return regra;
  const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  const titulo = texto(o.titulo);
  if (!titulo) return { ok: false, erro: "Dê um título para a tarefa." };
  if (titulo.length > 200) return { ok: false, erro: "O título vai até 200 caracteres." };
  return { ok: true, dados: { regra: regra.dados, titulo, modeloId: texto(o.modeloId), stageId: texto(o.stageId), responsavelId: texto(o.responsavelId) } };
}

/**
 * O título da tarefa daquela ocorrência: "{mês}" vira "12/2026" e "{data}",
 * "10/12/2026". Até 200 caracteres.
 */
export function tituloDaOcorrencia(titulo: string, ocorrencia: string): string {
  const [ano, mes, dia] = ocorrencia.split("-");
  const t = titulo
    .trim()
    .replaceAll("{mês}", `${mes}/${ano}`)
    .replaceAll("{mes}", `${mes}/${ano}`)
    .replaceAll("{data}", `${dia}/${mes}/${ano}`);
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}
