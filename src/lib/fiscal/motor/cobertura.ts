// A tela Cobertura do Fiscal (04/12/2026, MIG-1056 fase 3, desenho A). Puro.
//
// O veredito, os motivos e a variação de CT-e vêm prontos do motor
// (`avaliacao`, API-CONNECT §11.1.4). Aqui só se arruma para a tela: o nome do
// veredito, a variação de NF-e e de cada série contra o mês anterior (a conta
// simples de dois números que o motor já deu) e um dia por coluna no gráfico.

import type { AvaliacaoDaCobertura, CoberturaDoMotor } from "@/lib/sped/telasDoMotor";

export const CAMINHO_DA_COBERTURA = "/sped-fiscal/cobertura";

export type Veredito = { rotulo: string; tom: "sucesso" | "atencao" | "perigo" | "neutro" };

/** O nome do SPED Generator para cada cor do semáforo. */
export function vereditoDaCobertura(semaforo: AvaliacaoDaCobertura["semaforo"] | null | undefined): Veredito {
  if (semaforo === "verde") return { rotulo: "Pode gerar", tom: "sucesso" };
  if (semaforo === "amarelo") return { rotulo: "Gere sabendo disto", tom: "atencao" };
  if (semaforo === "vermelho") return { rotulo: "Não gere assim", tom: "perigo" };
  return { rotulo: "Sem avaliação", tom: "neutro" };
}

const PERCENTUAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

/** A variação como o motor manda (fração: "-0.4100" é −41%) em texto: "−41%". `null` é "—". */
export function variacaoEmTexto(fracao: number | null): string {
  if (fracao === null || !Number.isFinite(fracao)) return "—";
  return `${PERCENTUAL.format(fracao * 100).replace("-", "−")}%`;
}

/** A fração de `atual` contra `anterior`; sem o anterior (ou zero), não há variação. */
export function variacao(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null || anterior === 0) return null;
  return (atual - anterior) / anterior;
}

export function fracaoDoMotor(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export type DiaDoGrafico = { dia: string; data: string; cte: number; semNada: boolean };

/**
 * Um dia por coluna, do 1º ao último dia da competência: o dia sem CT-e entra
 * com zero (não some do eixo), e o motor diz quais dias não tiveram documento
 * nenhum (`dias_sem_nada`).
 */
export function diasDoGrafico(competencia: string, registro: Pick<CoberturaDoMotor, "cte_por_dia" | "dias_sem_nada">): DiaDoGrafico[] {
  const [a, m] = competencia.split("-").map(Number);
  if (!a || !m) return [];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const semNada = new Set(registro.dias_sem_nada.map((d) => d.slice(0, 10)));
  return Array.from({ length: ultimo }, (_, i) => {
    const dia = String(i + 1).padStart(2, "0");
    const data = `${competencia}-${dia}`;
    return { dia, data, cte: registro.cte_por_dia[data] ?? 0, semNada: semNada.has(data) };
  });
}

export type LinhaDaSerie = { serie: string; atual: number | null; anterior: number | null; variacao: number | null };

/** As séries de CT-e das duas competências, lado a lado; a que só existe numa aparece com "—" na outra. */
export function seriesComparadas(atual: Record<string, number>, anterior: Record<string, number> | null): LinhaDaSerie[] {
  const series = [...new Set([...Object.keys(atual), ...Object.keys(anterior ?? {})])].sort((x, y) => x.localeCompare(y, "pt-BR", { numeric: true }));
  return series.map((serie) => {
    const a = atual[serie] ?? null;
    const b = anterior ? (anterior[serie] ?? null) : null;
    return { serie, atual: a, anterior: b, variacao: variacao(a, b) };
  });
}
