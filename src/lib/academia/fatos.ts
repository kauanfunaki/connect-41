// As contas das conquistas novas da Academia que pedem uma lista (Ajustes
// Gerais 7C, FUN-972, 02/12/2026). Puro: o servidor lê as linhas
// (`conquistasServidor.ts`) e as regras de `conquistas.ts` comparam o número
// que sai daqui com o alvo.
//
// "Dias de trabalho" são os da sequência do 7B (`sequencia.ts`): segunda a
// sexta, fora os feriados do escritório.

import { CATEGORIA_DA_EVOLUCAO } from "./hall";
import { mesesAntes, numeroDoMes } from "./evolucao";
import { montarRanking, type LinhaDoResultado } from "./ranking";
import { mesAnterior, type Teste } from "./regras";
import { ehDiaDeTrabalho, type FeriadosDoEscritorio } from "./sequencia";
import { diasNoMes } from "@/lib/datas/calendario";

/**
 * A maior série de rodadas seguidas com 100% de precisão. `precisoes` vem na
 * ordem em que as rodadas foram feitas (só as que contam: digitação valendo
 * no Médio ou no Difícil — a do Fácil nem conta nem quebra).
 */
export function maiorSerieComPrecisaoTotal(precisoes: readonly number[]): number {
  let atual = 0;
  let maior = 0;
  for (const p of precisoes) {
    atual = p >= 100 ? atual + 1 : 0;
    if (atual > maior) maior = atual;
  }
  return maior;
}

/** Uma linha da pessoa no Hall dos campeões. */
export type LugarNoHall = { mes: string; categoria: string; posicao: number };

/** O maior número de testes diferentes (a maior evolução não conta) em que a pessoa ficou em 1º num mesmo mês. */
export function maisPrimeirosNoMesmoMes(hall: readonly LugarNoHall[]): number {
  const porMes = new Map<string, Set<string>>();
  for (const l of hall) {
    if (l.posicao !== 1 || l.categoria === CATEGORIA_DA_EVOLUCAO) continue;
    const testes = porMes.get(l.mes) ?? new Set<string>();
    testes.add(l.categoria);
    porMes.set(l.mes, testes);
  }
  return Math.max(0, ...[...porMes.values()].map((s) => s.size));
}

/** A maior série de meses seguidos no pódio (1º a 3º) do mesmo teste. */
export function maiorSerieNoPodio(hall: readonly LugarNoHall[]): number {
  const porTeste = new Map<string, Set<string>>();
  for (const l of hall) {
    if (l.posicao > 3 || l.categoria === CATEGORIA_DA_EVOLUCAO) continue;
    const meses = porTeste.get(l.categoria) ?? new Set<string>();
    meses.add(l.mes);
    porTeste.set(l.categoria, meses);
  }
  let maior = 0;
  for (const meses of porTeste.values()) {
    for (const mes of meses) {
      // Começa a contar só no primeiro mês da série (o anterior não está).
      if (meses.has(mesAnterior(mes))) continue;
      let n = 0;
      for (let m = mes; meses.has(m); m = mesSeguinte(m)) n++;
      if (n > maior) maior = n;
    }
  }
  return maior;
}

function mesSeguinte(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/** O dia com mais tentativas valendo: `porDia` é dia → quantas. */
export function maiorDiaCheio(porDia: Iterable<readonly [string, number]>): number {
  let maior = 0;
  for (const [, n] of porDia) if (n > maior) maior = n;
  return maior;
}

/** Os dias de trabalho de um mês ("AAAA-MM"), em ordem. */
export function diasDeTrabalhoDoMes(mes: string, feriados?: FeriadosDoEscritorio): string[] {
  const [a, m] = mes.split("-").map(Number);
  const dias: string[] = [];
  for (let d = 1; d <= diasNoMes(a, m); d++) {
    const dia = `${mes}-${String(d).padStart(2, "0")}`;
    if (ehDiaDeTrabalho(dia, feriados)) dias.push(dia);
  }
  return dias;
}

/**
 * Quantos meses tiveram tentativa valendo em todos os dias de trabalho. Só os
 * meses encerrados, ou o de agora quando o último dia de trabalho dele já
 * passou ou é hoje (e foi feito): o mês em andamento ainda pode falhar.
 */
export function mesesSemFalta(diasComTentativa: Iterable<string>, hoje: string, feriados?: FeriadosDoEscritorio): number {
  const dias = new Set(diasComTentativa);
  const meses = new Set([...dias].map((d) => d.slice(0, 7)));
  let n = 0;
  for (const mes of meses) {
    const doMes = diasDeTrabalhoDoMes(mes, feriados);
    if (doMes.length === 0 || doMes[doMes.length - 1] > hoje) continue;
    if (doMes.every((d) => dias.has(d))) n++;
  }
  return n;
}

/** Os meses anteriores da média da "Virada" (a regra aprovada: os 3 meses antes do mês do resultado). */
export const MESES_DA_VIRADA = 3;

/**
 * A evolução da pessoa no mês do resultado (a "Virada", regra aprovada pelo
 * Kauan): o número do mês contra a média dos números dela nos 3 meses
 * anteriores. O número do mês é o do ranking geral (`montarRanking` com todos
 * os níveis → `numeroDoMes`), o mesmo da evolução. Mês anterior sem resultado
 * fica de fora da média; sem nenhum mês anterior com resultado (ou sem
 * resultado no mês), nulo — não ganha. `linhas` são os resultados valendo da
 * pessoa no teste (com o `mes` de cada um). Em %, com uma casa.
 */
export function evolucaoDaPessoa(teste: Teste, linhas: readonly (LinhaDoResultado & { mes: string })[], mes: string): number | null {
  const numero = (m: string) => {
    const [p] = montarRanking(teste, linhas.filter((l) => l.mes === m), null);
    return p ? numeroDoMes(teste, p) : null;
  };
  const atual = numero(mes);
  if (atual === null) return null;
  const antes = mesesAntes(mes, MESES_DA_VIRADA).flatMap((m) => {
    const n = numero(m);
    return n === null ? [] : [n];
  });
  if (antes.length === 0) return null;
  const media = antes.reduce((a, b) => a + b, 0) / antes.length;
  if (media <= 0) return null;
  return Math.round(((atual - media) / media) * 1000) / 10;
}

/** Os meses que o servidor lê para a "Virada": o do resultado e os 3 anteriores. */
export const mesesDaVirada = (mes: string): string[] => [mes, ...mesesAntes(mes, MESES_DA_VIRADA)];

/** O mês com mais parabéns recebidos, somando as fontes (ranking/Hall e Feed): cada uma, mês → quantos. */
export function maisParabensNumMes(...fontes: Iterable<readonly [string, number]>[]): number {
  const soma = new Map<string, number>();
  for (const f of fontes) for (const [mes, n] of f) soma.set(mes, (soma.get(mes) ?? 0) + n);
  return Math.max(0, ...soma.values());
}

/** Uma meta do histórico, para a série das "Três metas". */
export type MetaDoHistorico = { prazo: string; diaBatida: string | null; encerrada: boolean };

/**
 * A maior série de metas batidas no prazo, uma atrás da outra (na ordem em
 * que foram definidas). Batida no prazo soma; batida depois do prazo, vencida
 * sem bater ou trocada/tirada sem bater zera; a de agora, ainda em andamento,
 * não soma nem zera.
 */
export function maiorSerieDeMetas(metas: readonly MetaDoHistorico[], hoje: string): number {
  let atual = 0;
  let maior = 0;
  for (const m of metas) {
    if (m.diaBatida !== null && m.diaBatida <= m.prazo) {
      atual++;
      if (atual > maior) maior = atual;
    } else if (m.diaBatida !== null || m.encerrada || m.prazo < hoje) {
      atual = 0;
    }
  }
  return maior;
}
