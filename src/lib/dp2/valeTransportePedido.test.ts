// O pedido do vale-transporte usa os mesmos dias úteis do desconto na folha
// (bug-1053, 04/12/2026).

import { describe, expect, it } from "vitest";
import { calcularMes, CONVENCAO_DA_CLT, type EmpresaDoMotor, type VinculoDoMotor } from "./mensal";
import type { FeriasNoMes } from "./periodosDeFerias";
import { RUBRICAS_PADRAO, type PapelDaRubrica, type RubricaDoMotor } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";
import { pedidoDoValeTransporte } from "./valeTransporte";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const rubricas = new Map<PapelDaRubrica, RubricaDoMotor>(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel!, r]));
const tabelas = (() => {
  const r = tabelasDaCompetencia("2026-12");
  if (!r.ok) throw new Error(r.faltam.join(", "));
  return r.tabelas;
})();
const empresa: EmpresaDoMotor = { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 };
const vinculo = (extra: Partial<VinculoDoMotor> = {}): VinculoDoMotor => ({
  salarioBase: 3000,
  tipoSalario: "MENSAL",
  horasMensais: 220,
  dependentesIrrf: 0,
  filhosSalarioFamilia: 0,
  insalubridade: "NENHUM",
  periculosidade: false,
  valeTransporte: true,
  vtCustoDiario: 2,
  aprendiz: false,
  ...extra,
});
// O mês do bug: dezembro de 2026, 26 dias úteis (sábado útil).
const dezembro = { ano: 2026, mes: 12, admissao: d("2024-01-02"), desligamento: null, rubricas, tabelas, convencao: CONVENCAO_DA_CLT, empresa, diasUteis: 26, diasDeDescanso: 5, eventos: [] };
// 10 dias de férias de 08 a 17/12/2026.
const ferias: FeriasNoMes = { diasDeFerias: 10, diasCorridos: 10, primeiroMes: true, ferias: 1000, terco: 333.33, abono: 0, tercoAbono: 0, inssRetido: 0, irrfRetido: 0, liquidoPago: 0, periodo: "08/12 a 17/12" };

const doVt = (c: ReturnType<typeof calcularMes>) => c.itens.filter((i) => i.papel === "VALE_TRANSPORTE");

describe("vale-transporte do mês com férias", () => {
  it("a folha desconta 17 dias úteis (26 × 20/30) e grava os dias no item", () => {
    const c = calcularMes({ ...dezembro, vinculo: vinculo(), ferias: [ferias] });
    expect(doVt(c)).toHaveLength(1);
    expect(doVt(c)[0]).toMatchObject({ valor: 34, diasUteis: 17 });
  });

  it("o pedido usa os mesmos 17 dias: pedido 34,00, desconto 34,00, empresa 0,00", () => {
    const c = calcularMes({ ...dezembro, vinculo: vinculo(), ferias: [ferias] });
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 26, itens: c.itens })).toEqual({ dias: 17, compra: 34, desconto: 34, custoDaEmpresa: 0 });
  });

  it("mês cheio continua: 26 dias, pedido 52,00, desconto 52,00", () => {
    const c = calcularMes({ ...dezembro, vinculo: vinculo() });
    expect(doVt(c)[0]).toMatchObject({ valor: 52, diasUteis: 26 });
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 26, itens: c.itens })).toEqual({ dias: 26, compra: 52, desconto: 52, custoDaEmpresa: 0 });
  });

  it("quando 6% do salário é menor que o custo, a diferença é da empresa", () => {
    // 1.000,00 × 6% = 60,00; custo 5,00 × 26 = 130,00: empresa paga 70,00.
    const c = calcularMes({ ...dezembro, vinculo: vinculo({ salarioBase: 1000, vtCustoDiario: 5 }) });
    expect(pedidoDoValeTransporte({ custoDiario: 5, diasUteisDoMes: 26, itens: c.itens })).toEqual({ dias: 26, compra: 130, desconto: 60, custoDaEmpresa: 70 });
  });
});

describe("pedidoDoValeTransporte", () => {
  it("antes do cálculo, o mês cheio e sem desconto", () => {
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 26, itens: null })).toEqual({ dias: 26, compra: 52, desconto: null, custoDaEmpresa: null });
  });

  it("calculado sem o VT na folha (mês todo fora): nada a pedir", () => {
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 26, itens: [] })).toEqual({ dias: 0, compra: 0, desconto: 0, custoDaEmpresa: 0 });
  });

  it("cálculo anterior à correção (item sem os dias): mês cheio, como antes", () => {
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 26, itens: [{ papel: "VALE_TRANSPORTE", valor: 34 }] })).toMatchObject({ dias: 26, compra: 52 });
  });

  it("sem custo diário no contrato, sem pedido", () => {
    expect(pedidoDoValeTransporte({ custoDiario: null, diasUteisDoMes: 26, itens: [{ papel: "VALE_TRANSPORTE", valor: 180, diasUteis: 26 }] })).toEqual({ dias: 26, compra: null, desconto: 180, custoDaEmpresa: null });
  });
});
