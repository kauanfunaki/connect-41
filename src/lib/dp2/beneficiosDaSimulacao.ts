// Os benefícios no "Simular custo" de DP › Colaboradores (15/12/2026,
// MEL-1349): a pessoa marca o vale-alimentação, o vale-refeição, o plano de
// saúde e o vale-transporte, com o valor do mês, e a simulação soma ao custo
// da empresa. Nada é gravado.
//
// - VA, VR e plano de saúde: o valor do mês é o que a empresa paga. Não entram
//   na base do INSS, do FGTS nem das provisões (o VA e o VR pelo PAT, o plano
//   pelo art. 458, § 2º, IV, da CLT), então só somam.
// - Vale-transporte: o valor é o custo das passagens do mês. O empregado paga
//   até 6% do salário básico (Lei 7.418/1985, art. 4º), limitado ao custo; a
//   empresa paga o resto. O desconto sai do líquido.

import { r2 } from "@/lib/rescisao/constantes";
import { VALE_TRANSPORTE_PCT } from "./mensal";
import type { CustoSimulado } from "./utilitarios";

export type ChaveDoBeneficio = "va" | "vr" | "plano" | "vt";

/** O valor mensal de cada benefício marcado; o que não veio não entra. */
export type BeneficiosDaSimulacao = Partial<Record<ChaveDoBeneficio, number>>;

export const ROTULO_DO_BENEFICIO: Record<ChaveDoBeneficio, string> = {
  va: "Vale-alimentação",
  vr: "Vale-refeição",
  plano: "Plano de saúde (parte da empresa)",
  vt: "Vale-transporte (parte da empresa)",
};

export type CustoComBeneficios = {
  /** O que a empresa paga de cada benefício no mês, na ordem de `ROTULO_DO_BENEFICIO`. */
  daEmpresa: { chave: ChaveDoBeneficio; rotulo: string; valor: number }[];
  /** O desconto do vale-transporte no empregado (até 6% do salário básico); 0 sem VT. */
  descontoDoVt: number;
  liquido: number;
  custoMensal: number;
  custoAnual: number;
};

/**
 * Soma os benefícios ao custo simulado pelo motor. `salarioBasico` é o salário
 * do mês sem adicionais (no horista, a hora × as horas do mês), a base dos 6%
 * do vale-transporte.
 */
export function custoComBeneficios(custo: CustoSimulado, beneficios: BeneficiosDaSimulacao, salarioBasico: number): CustoComBeneficios {
  const daEmpresa: CustoComBeneficios["daEmpresa"] = [];
  let descontoDoVt = 0;
  for (const chave of Object.keys(ROTULO_DO_BENEFICIO) as ChaveDoBeneficio[]) {
    const valor = beneficios[chave];
    if (valor === undefined || !(valor > 0)) continue;
    if (chave === "vt") {
      descontoDoVt = Math.min(r2(valor), r2((Math.max(0, salarioBasico) * VALE_TRANSPORTE_PCT) / 100));
      daEmpresa.push({ chave, rotulo: ROTULO_DO_BENEFICIO[chave], valor: r2(valor - descontoDoVt) });
    } else {
      daEmpresa.push({ chave, rotulo: ROTULO_DO_BENEFICIO[chave], valor: r2(valor) });
    }
  }
  const somaDaEmpresa = daEmpresa.reduce((s, b) => s + b.valor, 0);
  const custoMensal = r2(custo.custoMensal + somaDaEmpresa);
  return {
    daEmpresa,
    descontoDoVt,
    liquido: r2(custo.liquido - descontoDoVt),
    custoMensal,
    custoAnual: r2(custoMensal * 12),
  };
}

/**
 * Lê o valor de um benefício da URL: ausente, o benefício não foi marcado;
 * marcado sem um valor maior que zero, é erro (a caixa marcada pede o valor).
 */
export function lerBeneficio(bruto: string | undefined, ler: (s: string) => number | null): { ok: true; valor: number | undefined } | { ok: false } {
  if (bruto === undefined) return { ok: true, valor: undefined };
  const n = ler(bruto);
  if (n === null || !(n > 0)) return { ok: false };
  return { ok: true, valor: n };
}
