import { describe, expect, it } from "vitest";
import { custoComBeneficios, lerBeneficio } from "./beneficiosDaSimulacao";
import { lerNumero } from "./entrada";
import type { CustoSimulado } from "./utilitarios";

const custo: CustoSimulado = {
  bruto: 3000,
  liquido: 2600,
  inss: 250,
  irrf: 150,
  fgts: 240,
  encargos: 1000,
  provisoes: 600,
  custoMensal: 4600,
  custoAnual: 55200,
};

describe("benefícios no Simular custo (MEL-1349)", () => {
  it("sem benefício, o custo do motor fica como está", () => {
    const r = custoComBeneficios(custo, {}, 3000);
    expect(r).toEqual({ daEmpresa: [], descontoDoVt: 0, liquido: 2600, custoMensal: 4600, custoAnual: 55200 });
  });

  it("VA, VR e plano somam inteiros ao custo da empresa, sem mexer no líquido", () => {
    const r = custoComBeneficios(custo, { va: 500, vr: 600.5, plano: 350 }, 3000);
    expect(r.daEmpresa.map((b) => [b.chave, b.valor])).toEqual([
      ["va", 500],
      ["vr", 600.5],
      ["plano", 350],
    ]);
    expect(r.liquido).toBe(2600);
    expect(r.custoMensal).toBe(6050.5);
    expect(r.custoAnual).toBe(72606);
  });

  it("vale-transporte: o empregado paga 6% do salário básico e a empresa o resto", () => {
    const r = custoComBeneficios(custo, { vt: 400 }, 3000);
    expect(r.descontoDoVt).toBe(180);
    expect(r.daEmpresa).toEqual([{ chave: "vt", rotulo: "Vale-transporte (parte da empresa)", valor: 220 }]);
    expect(r.liquido).toBe(2420);
    expect(r.custoMensal).toBe(4820);
  });

  it("vale-transporte mais barato que os 6%: o desconto para no custo e a empresa não paga nada", () => {
    const r = custoComBeneficios(custo, { vt: 120 }, 3000);
    expect(r.descontoDoVt).toBe(120);
    expect(r.daEmpresa[0].valor).toBe(0);
    expect(r.custoMensal).toBe(4600);
  });

  it("valor zero ou negativo não entra", () => {
    expect(custoComBeneficios(custo, { va: 0, vr: -10 }, 3000).daEmpresa).toEqual([]);
  });

  it("lê o valor da URL: ausente não marca, marcado sem valor é erro", () => {
    expect(lerBeneficio(undefined, lerNumero)).toEqual({ ok: true, valor: undefined });
    expect(lerBeneficio("1.234,56", lerNumero)).toEqual({ ok: true, valor: 1234.56 });
    expect(lerBeneficio("", lerNumero)).toEqual({ ok: false });
    expect(lerBeneficio("0", lerNumero)).toEqual({ ok: false });
  });
});
