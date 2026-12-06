// "A Ceci sugere" da Abertura automática (06/12/2026, MEL-1137, alternativa A
// com a observação do Kauan): o que o quadro abre à mão com a mesma cara todo
// mês ou toda semana vira a sugestão de um gatilho por data, já preenchido.
//
// É uma regra, e não uma chamada à IA: lê as tarefas abertas à mão no quadro
// nos últimos meses, junta as de mesmo título (sem a parte que muda, como a
// empresa, o mês ou a data) e vê se elas se repetem num dia parecido. Não gasta
// teto de agente nenhum. Para descrever com as próprias palavras, a tela leva
// ao chat da Ceci, no canto.
//
// Regra pura, sem banco.

import { diaDaSemana, lerIso, somarDias } from "@/lib/datas/calendario";
import { NOMES_DOS_DIAS, type RegraDaData } from "./gatilhoPorData";

export type TarefaAberta = {
  titulo: string;
  /** O dia em que foi aberta, "AAAA-MM-DD" no dia de Brasília. */
  abertaEm: string;
  responsavelId: string | null;
};

export type SugestaoDeGatilho = {
  /** O nome da tarefa, sem a parte que muda: "Conciliação bancária". */
  nome: string;
  regra: RegraDaData;
  /** O título que o gatilho grava: "Conciliação bancária — {mês}". */
  titulo: string;
  responsavelId: string | null;
  /** Por que a sugestão: "aberta à mão em 6 dos últimos 6 meses, entre os dias 8 e 11". */
  porque: string;
  vezes: number;
};

/** Quantos meses e semanas para trás a regra olha. */
export const MESES_OLHADOS = 6;
export const SEMANAS_OLHADAS = 8;
/** Em quantos dos meses (ou semanas) a tarefa precisa ter aparecido. */
const MESES_MINIMOS = 4;
const SEMANAS_MINIMAS = 6;
/** Até quantos dias de diferença entre o dia mais cedo e o mais tarde do mês. */
const ESPALHAMENTO_MAXIMO = 7;
/** Quantas sugestões a tela mostra, no máximo. */
export const SUGESTOES_NO_MAXIMO = 3;

const MESES_POR_EXTENSO = /\b(janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/gi;

/** O nome sem a parte que muda: corta no " — ", " - " ou "(", e tira mês e números. */
export function nomeSemAParteQueMuda(titulo: string): string {
  const antes = titulo.split(/\s[—–-]\s|\s·\s|\(/)[0] ?? "";
  return antes
    .replace(MESES_POR_EXTENSO, " ")
    .replace(/[\d/.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // "Folha de dezembro" sem o mês fica "Folha de": a preposição solta sai.
    .replace(/\s(de|do|da|dos|das|em|no|na)$/i, "")
    .trim();
}

/** A chave que junta as tarefas: o nome em minúsculas e sem acento. */
export function chaveDoNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function maisFrequente<T>(valores: T[]): T | null {
  const contagem = new Map<T, number>();
  let melhor: T | null = null;
  let maior = 0;
  for (const v of valores) {
    const n = (contagem.get(v) ?? 0) + 1;
    contagem.set(v, n);
    if (n > maior) {
      maior = n;
      melhor = v;
    }
  }
  return melhor;
}

function mediana(numeros: number[]): number {
  const o = [...numeros].sort((a, b) => a - b);
  return o[Math.floor((o.length - 1) / 2)];
}

/**
 * As sugestões de gatilho por data a partir das tarefas abertas à mão.
 * `jaCobertas` são as chaves (`chaveDoNome`) dos títulos que já têm gatilho por
 * data no quadro: essas não voltam como sugestão.
 */
export function sugestoesDeGatilho(tarefas: TarefaAberta[], hoje: string, jaCobertas: ReadonlySet<string> = new Set()): SugestaoDeGatilho[] {
  const grupos = new Map<string, { nome: string; tarefas: TarefaAberta[] }>();
  for (const t of tarefas) {
    const nome = nomeSemAParteQueMuda(t.titulo);
    if (nome.length < 4) continue;
    const chave = chaveDoNome(nome);
    if (jaCobertas.has(chave)) continue;
    const g = grupos.get(chave) ?? { nome, tarefas: [] };
    g.tarefas.push(t);
    grupos.set(chave, g);
  }

  const inicioDasSemanas = somarDias(somarDias(hoje, -diaDaSemana(hoje)), -7 * (SEMANAS_OLHADAS - 1));
  const hojeYmd = lerIso(hoje);
  if (!hojeYmd) return [];
  const mesesOlhados = new Set<string>();
  for (let m = 0; m < MESES_OLHADOS; m++) {
    const d = new Date(Date.UTC(hojeYmd.ano, hojeYmd.mes - 1 - m, 1));
    mesesOlhados.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  const sugestoes: SugestaoDeGatilho[] = [];
  for (const { nome, tarefas: doGrupo } of grupos.values()) {
    const responsavelId = maisFrequente(doGrupo.map((t) => t.responsavelId).filter((r): r is string => r != null));

    // Toda semana: em quase todas as semanas olhadas, quase sempre no mesmo dia.
    const daJanela = doGrupo.filter((t) => t.abertaEm >= inicioDasSemanas && t.abertaEm <= hoje);
    const semanas = new Set(daJanela.map((t) => somarDias(t.abertaEm, -diaDaSemana(t.abertaEm))));
    const dias = daJanela.map((t) => diaDaSemana(t.abertaEm));
    const diaComum = maisFrequente(dias);
    if (semanas.size >= SEMANAS_MINIMAS && diaComum !== null && dias.filter((d) => d === diaComum).length >= dias.length * 0.75) {
      const nomeDoDia = NOMES_DOS_DIAS[diaComum];
      sugestoes.push({
        nome,
        regra: { frequencia: "SEMANAL", diaDaSemana: diaComum, ajuste: "ADIA" },
        titulo: `${nome} — {data}`,
        responsavelId,
        porque: `aparece em ${semanas.size} das últimas ${SEMANAS_OLHADAS} semanas, quase sempre ${diaComum >= 5 ? "no" : "na"} ${nomeDoDia}.`,
        vezes: daJanela.length,
      });
      continue;
    }

    // Todo mês: em quase todos os meses olhados, num dia parecido.
    const doMes = doGrupo.filter((t) => mesesOlhados.has(t.abertaEm.slice(0, 7)));
    const meses = new Set(doMes.map((t) => t.abertaEm.slice(0, 7)));
    if (meses.size < MESES_MINIMOS) continue;
    const diasDoMes = doMes.map((t) => Number(t.abertaEm.slice(8, 10)));
    const menor = Math.min(...diasDoMes);
    const maior = Math.max(...diasDoMes);
    if (maior - menor > ESPALHAMENTO_MAXIMO) continue;
    const dia = mediana(diasDoMes);
    sugestoes.push({
      nome,
      regra: { frequencia: "MENSAL", regra: "DIA_DO_MES", dia, ajuste: "ADIA" },
      titulo: `${nome} — {mês}`,
      responsavelId,
      porque:
        menor === maior
          ? `aberta à mão em ${meses.size} dos últimos ${MESES_OLHADOS} meses, sempre no dia ${menor}.`
          : `aberta à mão em ${meses.size} dos últimos ${MESES_OLHADOS} meses, entre os dias ${menor} e ${maior}.`,
      vezes: doMes.length,
    });
  }

  return sugestoes.sort((a, b) => b.vezes - a.vezes || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, SUGESTOES_NO_MAXIMO);
}
