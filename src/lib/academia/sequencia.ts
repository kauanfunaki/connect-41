// O desafio do dia e a sequência de dias (Academia, Fase 2, 11/11/2026 —
// Controle interno funcionalidade-594, escolhas do Kauan em 10/11). Puro, sem
// banco: o servidor lê os dias em que a pessoa fez o desafio e passa para cá.
//
// A sequência conta os dias DE TRABALHO do escritório com o desafio feito,
// seguidos (decisão 15 do Kauan, Ajustes Gerais 7B, 02/12/2026):
//   - dia de trabalho = segunda a sexta (a jornada do escritório), fora os
//     feriados do escritório (os nacionais e os de /admin/feriados);
//   - sábado, domingo e feriado não quebram; feito nesse dia, soma (resposta
//     do Kauan às perguntas do 7B, 02/12/2026: "todas pela recomendação");
//   - um dia de trabalho perdido por semana é perdoado ("uma folga por
//     semana"; a semana vai de segunda a domingo, como a ISO);
//   - o segundo dia de trabalho perdido na mesma semana zera;
//   - hoje ainda sem o desafio não quebra nada: o dia não acabou.
//
// Até a 7B, sábado e domingo feitos contavam, e o feriado era um dia útil
// como os outros (perdê-lo gastava a folga da semana).
//
// Notion 07/12, ponto 15 (FUN-1192): a sequência não se perde quando a
// pessoa não está trabalhando.
//   - os dias sem expediente do escritório (ponte, troca de feriado, férias
//     coletivas, em /admin/feriados) entram com os feriados: chegam pelo
//     mesmo `feriadosDoEscritorio`;
//   - as ausências da pessoa que o Connect já conhece (férias, afastamento,
//     atestado, licença, falta abonada e a folga da escala — ver
//     ./ausencias.ts) também não quebram nem gastam a folga da semana. O dia
//     ausente não soma sozinho; feito, soma, como no feriado.
//
// Ponto 19.12 (FUN-1192): nada da sequência é gravado — nem a atual, nem o
// recorde ("maior"), nem o dia perdido. Tudo sai daqui, a cada leitura, com os
// registros do momento; então o registro de ausência feito depois do dia (o
// atestado lançado dias depois, a folga marcada na escala retroativamente)
// conserta a sequência e o recorde na leitura seguinte. As conquistas de
// sequência saem do recorde (`fatosDaPessoa`) e ganham a data no Feed nessa
// leitura. Não existe aviso de "perdeu a sequência" para desfazer.

import { diaDaSemana, ehFimDeSemana, somarDias } from "@/lib/datas/calendario";

/** A partir de quantos dias seguidos a chama aparece no chapéu do topo. */
export const SEQUENCIA_MINIMA_DA_CHAMA = 2;

/** Os feriados do escritório ("AAAA-MM-DD"): um Set, ou o Map data → nome de `feriadosDoEscritorio`. */
export type FeriadosDoEscritorio = { has(dia: string): boolean };

const SEM_FERIADOS: FeriadosDoEscritorio = new Set<string>();

/** A segunda-feira da semana do dia — a chave da "folga da semana". */
export const segundaDaSemana = (dia: string) => somarDias(dia, -diaDaSemana(dia));

/** Segunda a sexta, fora os feriados do escritório. */
export const ehDiaDeTrabalho = (dia: string, feriados: FeriadosDoEscritorio = SEM_FERIADOS) => !ehFimDeSemana(dia) && !feriados.has(dia);

export type Sequencia = {
  /** Os dias da sequência de agora (só os feitos contam). */
  atual: number;
  /** A maior sequência que a pessoa já fez. */
  maior: number;
  feitoHoje: boolean;
  /** A folga desta semana já foi usada na sequência de agora. */
  folgaUsada: boolean;
};

/**
 * A sequência a partir dos dias feitos ("AAAA-MM-DD", em qualquer ordem e com
 * repetição) até `hoje`, contando só os dias de trabalho (`ehDiaDeTrabalho`).
 * Dias depois de hoje são ignorados.
 */
export function sequenciaDeDias(
  feitos: Iterable<string>,
  hoje: string,
  feriados: FeriadosDoEscritorio = SEM_FERIADOS,
  /** Os dias em que a pessoa estava ausente (férias, afastamento, folga) — ver ./ausencias.ts. */
  ausencias: FeriadosDoEscritorio = SEM_FERIADOS,
): Sequencia {
  const dias = new Set([...feitos].filter((d) => d <= hoje));
  if (dias.size === 0) return { atual: 0, maior: 0, feitoHoje: false, folgaUsada: false };
  const primeiro = [...dias].sort()[0];
  let atual = 0;
  let maior = 0;
  // A semana (segunda) em que a folga já foi usada. Fica mesmo quando a
  // sequência zera: a semana teve a sua folga.
  let folga: string | null = null;
  for (let d = primeiro; d <= hoje; d = somarDias(d, 1)) {
    if (dias.has(d)) {
      atual++;
      if (atual > maior) maior = atual;
      continue;
    }
    // Fim de semana, feriado, dia sem expediente e ausência da pessoa sem o
    // desafio não quebram nem gastam a folga.
    if (!ehDiaDeTrabalho(d, feriados) || ausencias.has(d) || d === hoje || atual === 0) continue;
    const semana = segundaDaSemana(d);
    if (folga === semana) atual = 0;
    else folga = semana;
  }
  return { atual, maior, feitoHoje: dias.has(hoje), folgaUsada: atual > 0 && folga === segundaDaSemana(hoje) };
}

/** Um dia de trabalho no quadro da sequência do Início. */
/** "vazio": depois de hoje, ou antes do primeiro desafio da pessoa. "ausencia": a pessoa de férias, afastada ou de folga. */
export type EstadoDoDia = "feito" | "perdido" | "feriado" | "ausencia" | "hoje" | "vazio";
export type DiaDoQuadro = { dia: string; estado: EstadoDoDia; /** O nome do feriado. */ feriado: string | null };
export type SemanaDoQuadro = { segunda: string; dias: DiaDoQuadro[] };

/** Quantas semanas o quadro da sequência mostra no Início (a de hoje e as anteriores). */
export const SEMANAS_DO_QUADRO = 3;

/**
 * O quadro da sequência no Início (7B): as últimas semanas, de segunda a sexta
 * (a jornada do escritório), com o que aconteceu em cada dia. O feriado
 * aparece como feito quando a pessoa fez o desafio nele (ele soma); senão, como
 * feriado.
 */
export function quadroDaSequencia(
  feitos: Iterable<string>,
  hoje: string,
  feriados: ReadonlyMap<string, string> = new Map(),
  semanas = SEMANAS_DO_QUADRO,
  ausencias: FeriadosDoEscritorio = SEM_FERIADOS,
): SemanaDoQuadro[] {
  const dias = new Set(feitos);
  const primeiro = [...dias].sort()[0] ?? hoje;
  const desta = segundaDaSemana(hoje);
  return Array.from({ length: semanas }, (_, i) => {
    const segunda = somarDias(desta, -7 * (semanas - 1 - i));
    return {
      segunda,
      dias: Array.from({ length: 5 }, (_, j): DiaDoQuadro => {
        const dia = somarDias(segunda, j);
        const feriado = feriados.get(dia) ?? null;
        const estado: EstadoDoDia =
          dia <= hoje && dias.has(dia) ? "feito"
          : feriado !== null ? "feriado"
          : ausencias.has(dia) ? "ausencia"
          : dia > hoje ? "vazio"
          : dia === hoje ? "hoje"
          : dia < primeiro ? "vazio"
          : "perdido";
        return { dia, estado, feriado };
      }),
    };
  });
}

/** "1 dia", "5 dias". */
export const diasEmTexto = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/**
 * Qual texto do banco é o desafio do dia: o mesmo para todo mundo, pela data
 * de São Paulo. Um hash simples (FNV-1a) do dia, para os dias seguidos não
 * pegarem textos vizinhos. `quantos` é o número de textos ativos.
 */
export function indiceDoDesafio(dia: string, quantos: number): number {
  if (quantos <= 0) return 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < dia.length; i++) {
    h ^= dia.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % quantos;
}
