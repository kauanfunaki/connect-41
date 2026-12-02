// A coluna "Eu" do Ranking (Ajustes Gerais 7A, MEL-970, 02/12/2026 —
// alternativa C "Eu × todos", escolhida pelo Kauan): onde a pessoa está,
// quanto falta para passar o de cima e a evolução dela nos últimos 30 dias.
// Puro: o servidor lê o ranking e os resultados e passa para cá.
//
// Quanto falta: a diferença nos `pontos` do ranking (o número que ordena —
// PPM líquido num nível, PPM médio em "Todos", precisão ou soma ponderada na
// lógica, acertos nos atalhos, o percentual na média), arredondada para cima
// em uma casa: fazer o que falta põe a pessoa pelo menos empatada no número.
// Zero é empate no número — quem decide é o desempate do teste.
//
// O gráfico: um ponto por dia com resultado valendo, nos 30 dias até hoje (ou
// até o último dia do mês escolhido, quando ele já acabou). O número do dia é
// o do ranking, montado só com os resultados daquele dia: o PPM (no nível, o
// do melhor; em "Todos", a média ponderada), a precisão na lógica e os
// acertos nos atalhos.

import { evolucaoEmTexto, numeroDoMesEmTexto } from "./evolucao";
import { montarRanking, type LinhaDoResultado, type PosicaoNoRanking } from "./ranking";
import type { Nivel, Teste } from "./regras";

// ─── Quanto falta para o próximo ─────────────────────────────────────────────

export type FaltaParaOProximo = {
  posicao: number;
  participantes: number;
  /** A posição de quem está logo acima; nulo para o 1º. */
  acimaPosicao: number | null;
  /** Quanto falta nos pontos do ranking (uma casa, para cima); 0 é empate no número. Nulo para o 1º. */
  falta: number | null;
  /** Os pontos de quem olha sobre os de quem está acima, de 0 a 1 (1 para o 1º). */
  progresso: number;
};

const umaCasaParaCima = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e5) / 10;

/** Onde quem olha está no ranking e quanto falta para passar quem está logo acima. Nulo fora do ranking. */
export function faltaParaOProximo(ranking: readonly Pick<PosicaoNoRanking, "posicao" | "userId" | "pontos">[], userId: string): FaltaParaOProximo | null {
  const i = ranking.findIndex((p) => p.userId === userId);
  if (i < 0) return null;
  const eu = ranking[i];
  const acima = i > 0 ? ranking[i - 1] : null;
  if (!acima) return { posicao: eu.posicao, participantes: ranking.length, acimaPosicao: null, falta: null, progresso: 1 };
  const falta = umaCasaParaCima(Math.max(0, acima.pontos - eu.pontos));
  const progresso = acima.pontos > 0 ? Math.min(1, Math.max(0, eu.pontos / acima.pontos)) : 1;
  return { posicao: eu.posicao, participantes: ranking.length, acimaPosicao: acima.posicao, falta, progresso };
}

/** O recorte da coluna: um teste, ou a média de todos os testes. */
export type RecorteDaColuna = Teste | "media";

const formatar = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

/** A unidade dos pontos do ranking, no singular e no plural. */
function unidade(recorte: RecorteDaColuna, nivel: Nivel | null): [string, string] {
  if (recorte === "media") return ["ponto na média", "pontos na média"];
  if (recorte === "atalhos") return ["acerto", "acertos"];
  if (recorte === "logica") return nivel ? ["ponto de precisão", "pontos de precisão"] : ["ponto", "pontos"];
  return nivel ? ["PPM líquido", "PPM líquido"] : ["PPM", "PPM"];
}

/** "Faltam 3 PPM para o 11º", "Empatado com o 4º no número", "Na frente de todos". */
export function faltaEmTexto(recorte: RecorteDaColuna, nivel: Nivel | null, f: Pick<FaltaParaOProximo, "acimaPosicao" | "falta">): string {
  if (f.acimaPosicao === null || f.falta === null) return "Na frente de todos";
  if (f.falta === 0) return `Empatado com o ${f.acimaPosicao}º no número`;
  const [um, varios] = unidade(recorte, nivel);
  // Em português, o singular vai até antes de 2: "1,5 acerto".
  const singular = f.falta < 2;
  return `${singular ? "Falta" : "Faltam"} ${formatar(f.falta)} ${singular ? um : varios} para o ${f.acimaPosicao}º`;
}

// ─── O gráfico dos 30 dias ───────────────────────────────────────────────────

export const DIAS_DO_GRAFICO = 30;

const MS_DO_DIA = 86_400_000;
const paraData = (dia: string) => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
const paraDia = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** "AAAA-MM-DD" somado de `n` dias (negativo volta). */
export function somarDias(dia: string, n: number): string {
  return paraDia(paraData(dia) + n * MS_DO_DIA);
}

/** O último dia do mês "AAAA-MM". */
export function ultimoDiaDoMes(mes: string): string {
  const [a, m] = [Number(mes.slice(0, 4)), Number(mes.slice(5, 7))];
  return paraDia(Date.UTC(a, m, 0));
}

export type JanelaDoGrafico = { inicio: string; fim: string };

/**
 * Os 30 dias do gráfico: até hoje, no mês de hoje; até o último dia do mês,
 * num mês que já acabou.
 */
export function janelaDoGrafico(mes: string, hoje: string): JanelaDoGrafico {
  const fim = mes >= hoje.slice(0, 7) ? hoje : ultimoDiaDoMes(mes);
  return { inicio: somarDias(fim, -(DIAS_DO_GRAFICO - 1)), fim };
}

/** Os meses "AAAA-MM" que a janela toca (um ou dois) — o filtro da leitura. */
export const mesesDaJanela = (j: JanelaDoGrafico) => [...new Set([j.inicio.slice(0, 7), j.fim.slice(0, 7)])];

export type LinhaDoDia = LinhaDoResultado & { dia: string };
export type PontoDoGrafico = { dia: string; valor: number };
export type SerieDoGrafico = {
  pontos: PontoDoGrafico[];
  /** O último ponto menos o primeiro (uma casa); nulo com menos de dois pontos. */
  variacao: number | null;
};

const umaCasa = (n: number) => Math.round(n * 10) / 10;

/** O número do dia (ver o topo do arquivo). */
function numeroDoDia(teste: Teste, p: PosicaoNoRanking): number {
  if (teste === "logica") return umaCasa(p.precisao);
  if (teste === "atalhos") return umaCasa(p.pontos);
  return p.ppm ?? 0;
}

/**
 * A série do gráfico: um ponto por dia com resultado dentro da janela, do mais
 * antigo para o mais novo. `nivel` nulo é "Todos os níveis".
 */
export function serieDoGrafico(teste: Teste, nivel: Nivel | null, linhas: readonly LinhaDoDia[], janela: JanelaDoGrafico): SerieDoGrafico {
  const porDia = new Map<string, LinhaDoDia[]>();
  for (const l of linhas) {
    if (l.dia < janela.inicio || l.dia > janela.fim || (nivel && l.nivel !== nivel)) continue;
    const lista = porDia.get(l.dia) ?? [];
    lista.push(l);
    porDia.set(l.dia, lista);
  }
  const pontos = [...porDia.keys()].sort().flatMap((dia) => {
    const [p] = montarRanking(teste, porDia.get(dia)!, nivel);
    return p ? [{ dia, valor: numeroDoDia(teste, p) }] : [];
  });
  const variacao = pontos.length >= 2 ? umaCasa(pontos[pontos.length - 1].valor - pontos[0].valor) : null;
  return { pontos, variacao };
}

/** Onde o dia cai no eixo, de 0 (o primeiro da janela) a 1 (o último). */
export function posicaoDoDia(dia: string, janela: JanelaDoGrafico): number {
  const total = (paraData(janela.fim) - paraData(janela.inicio)) / MS_DO_DIA;
  return total > 0 ? Math.min(1, Math.max(0, (paraData(dia) - paraData(janela.inicio)) / MS_DO_DIA / total)) : 1;
}

/** Os pontos do gráfico, de 0 a 1 nos dois eixos (o `Sparkline`). Série reta fica no meio. */
export function pontosNormalizados(serie: readonly PontoDoGrafico[], janela: JanelaDoGrafico): { x: number; y: number }[] {
  const valores = serie.map((p) => p.valor);
  const [min, max] = [Math.min(...valores), Math.max(...valores)];
  return serie.map((p) => ({ x: posicaoDoDia(p.dia, janela), y: max > min ? (p.valor - min) / (max - min) : 0.5 }));
}

/** "62 PPM", "80%" ou "23 acertos" — o número de um ponto. */
export const valorDoDiaEmTexto = (teste: Teste, valor: number) => numeroDoMesEmTexto(teste, valor);

/** "+8 PPM", "−10%", "+2 acertos"; zero é "Sem variação". */
export function variacaoEmTexto(teste: Teste, v: number): string {
  if (v === 0) return "Sem variação";
  const sinal = v > 0 ? "+" : "−";
  if (teste === "logica") return evolucaoEmTexto(v);
  return `${sinal}${numeroDoMesEmTexto(teste, Math.abs(v))}`;
}

/** "02/11" — o dia no eixo. */
export const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
