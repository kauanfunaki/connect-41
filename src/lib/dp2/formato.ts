// Números da memória de cálculo do DP 2: "1.234,56", "7,5%", "10,5 h".
// Sem "R$" na memória: a conta fica mais curta e o holerite já diz que é real.

const DUAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ATE_QUATRO = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 4 });

export function reais(v: number): string {
  return DUAS.format(v);
}

/**
 * Os dias do cabeçalho do holerite: os do contrato no mês e, quando menos, os
 * pagos como salário (férias, afastamento pelo INSS e suspensão saem; achado da
 * validação da funcionalidade-763).
 */
export function diasDoHolerite(m: { diasTrabalhados?: number; diasDeSalario?: number }): string {
  const dias = m.diasTrabalhados ?? 30;
  const pagos = m.diasDeSalario;
  return pagos !== undefined && pagos < dias ? `${dias} dia(s) no mês, ${pagos} de salário` : `${dias} dia(s) no mês`;
}

export function pct(v: number): string {
  return `${ATE_QUATRO.format(v)}%`;
}

export function num(v: number): string {
  return ATE_QUATRO.format(v);
}

const ATE_SEIS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 6 });

/** Fatores com mais casas (o 0,133145 da redução do IRRF). */
export function fator(v: number): string {
  return ATE_SEIS.format(v);
}
