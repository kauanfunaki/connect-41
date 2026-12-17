// A conferência da multa do FGTS com a guia do FGTS Digital (17/12/2026,
// FUN-1277). O Connect não gera a guia: refaz a conta do portal e compara.
//
// - A multa: 40% de todos os depósitos do contrato, atualizados (Lei
//   8.036/1990, art. 18, § 1º); 20% no acordo (CLT art. 484-A, I, "b").
// - A conta do portal (Manual do FGTS Digital 1.70, item 4.1.1.2): o valor da
//   base para fins rescisórios, que a Caixa informa, mais o FGTS sobre as verbas
//   rescisórias (mês da rescisão, 13º e aviso indenizado) e o do mês anterior,
//   quando eles ainda não estão na base. Sobre o total, o percentual do motivo.
//
// Puro, sem banco.

import { FGTS_MULTA_PCT, r2 } from "@/lib/rescisao/constantes";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";
import { reais } from "./formato";

export type EntradaDaConferencia = {
  motivo: MotivoCanonico;
  /** O valor da base para fins rescisórios, do extrato da Caixa. */
  base: number;
  /** O FGTS sobre as verbas da rescisão, do cálculo do Connect. */
  fgtsDasVerbas: number;
  /** A base já traz o FGTS das verbas rescisórias. */
  incluiVerbas: boolean;
  /** O FGTS do mês anterior que ainda não estava na base (0 quando já está). */
  mesAnterior: number;
  /** O valor da indenização compensatória na guia do portal. */
  multaNaGuia: number;
};

export type ConferenciaDoFgts = {
  base: number;
  fgtsDasVerbas: number;
  incluiVerbas: boolean;
  mesAnterior: number;
  totalDaBase: number;
  percentual: number;
  esperada: number;
  multaNaGuia: number;
  /** A guia menos o esperado. */
  diferenca: number;
  bate: boolean;
  memoria: string;
};

/** Centavos de arredondamento da atualização não são divergência. */
const TOLERANCIA = 0.05;

/** Por que a rescisão não tem multa a conferir, ou nulo. */
export function recusaDaConferencia(motivo: MotivoCanonico, domestico: boolean): string | null {
  if (domestico) return "O empregado doméstico não tem a multa de 40%: a indenização compensatória de 3,2% é depositada todo mês (LC 150/2015, art. 22).";
  if (FGTS_MULTA_PCT[motivo] === 0) return "Este motivo não tem multa do FGTS.";
  return null;
}

export function conferirMultaDoFgts(e: EntradaDaConferencia): ConferenciaDoFgts {
  const taxa = FGTS_MULTA_PCT[e.motivo];
  const totalDaBase = r2(e.base + (e.incluiVerbas ? 0 : e.fgtsDasVerbas) + e.mesAnterior);
  const esperada = r2(totalDaBase * taxa);
  const diferenca = r2(e.multaNaGuia - esperada);
  const partes = [reais(e.base), ...(e.incluiVerbas ? [] : [`${reais(e.fgtsDasVerbas)} das verbas`]), ...(e.mesAnterior > 0 ? [`${reais(e.mesAnterior)} do mês anterior`] : [])];
  return {
    base: e.base,
    fgtsDasVerbas: e.fgtsDasVerbas,
    incluiVerbas: e.incluiVerbas,
    mesAnterior: e.mesAnterior,
    totalDaBase,
    percentual: taxa * 100,
    esperada,
    multaNaGuia: e.multaNaGuia,
    diferenca,
    bate: Math.abs(diferenca) <= TOLERANCIA,
    memoria: `(${partes.join(" + ")}) × ${taxa * 100}% = ${reais(esperada)}`,
  };
}

/** A conferência gravada na rescisão, ou nula quando não há ou não se lê. */
export function conferenciaGravada(bruto: unknown): ConferenciaDoFgts | null {
  const o = bruto as Partial<ConferenciaDoFgts> | null;
  return o && typeof o === "object" && typeof o.esperada === "number" && typeof o.multaNaGuia === "number" ? (o as ConferenciaDoFgts) : null;
}
