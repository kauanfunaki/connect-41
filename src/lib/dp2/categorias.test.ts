// Quem entra na folha de 13º (bug-1057, 04/12/2026): a tela «Quem entra no
// 13º» e o cálculo leem a mesma regra.

import { describe, expect, it } from "vitest";
import { entraNoDecimoAnual, motivoForaDoDecimoAnual } from "./categorias";
import { calcularDecimo } from "./decimo";
import { pagamentoDaConvocacao } from "./intermitente";
import type { VinculoDoMotor } from "./mensal";
import { RUBRICAS_PADRAO, type PapelDaRubrica, type RubricaDoMotor } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const rubricas = new Map<PapelDaRubrica, RubricaDoMotor>(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel!, r]));
const tabelas = (() => {
  const r = tabelasDaCompetencia("2026-12");
  if (!r.ok) throw new Error(r.faltam.join(", "));
  return r.tabelas;
})();
const vinculo = (extra: Partial<VinculoDoMotor> = {}): VinculoDoMotor => ({
  salarioBase: 3000,
  tipoSalario: "MENSAL",
  horasMensais: 220,
  dependentesIrrf: 0,
  filhosSalarioFamilia: 0,
  insalubridade: "NENHUM",
  periculosidade: false,
  valeTransporte: false,
  aprendiz: false,
  ...extra,
});

describe("quem entra na folha de 13º", () => {
  it("empregados entram, inclusive aprendiz, doméstico, prazo determinado e temporário", () => {
    for (const c of ["101", "102", "103", "104", "105", "106", null, undefined]) {
      expect(entraNoDecimoAnual(c)).toBe(true);
      expect(motivoForaDoDecimoAnual(c)).toBeNull();
    }
  });

  it("intermitente fica fora: o 13º vai a cada convocação (CLT, art. 452-A, § 6º)", () => {
    expect(entraNoDecimoAnual("111")).toBe(false);
    expect(motivoForaDoDecimoAnual("111")).toContain("convocação");
  });

  it("estagiário fica fora: estágio não é emprego (Lei 11.788/2008, art. 3º)", () => {
    expect(entraNoDecimoAnual("901")).toBe(false);
    expect(motivoForaDoDecimoAnual("901")).toContain("estágio não tem 13º");
  });

  it("sócio e autônomo ficam fora: sem vínculo de emprego", () => {
    expect(motivoForaDoDecimoAnual("723")).toContain("sócio");
    expect(motivoForaDoDecimoAnual("701")).toContain("autônomo");
  });
});

describe("folha de 13º com empregado, intermitente e estagiário na empresa", () => {
  // A empresa de teste do bug: um empregado elegível e um contrato de cada categoria fora.
  const contratos = [
    { nome: "Empregado", categoria: "101", vinculo: vinculo({ salarioBase: 3000 }) },
    { nome: "Intermitente", categoria: "111", vinculo: vinculo({ tipoSalario: "HORISTA", salarioBase: 20 }) },
    { nome: "Estagiário", categoria: "901", vinculo: vinculo({ salarioBase: 1500 }) },
  ];
  const elegiveis = contratos.filter((c) => entraNoDecimoAnual(c.categoria));

  it("a lista e o cálculo têm as mesmas pessoas: só o empregado", () => {
    expect(elegiveis.map((c) => c.nome)).toEqual(["Empregado"]);
  });

  it("1ª parcela (nov/2026) do empregado admitido antes do ano: 3.000 × 11/12 ÷ 2 = 1.375,00", () => {
    const c = calcularDecimo({ parcela: 1, ano: 2026, mesDoPagamento: 11, admissao: d("2020-01-01"), desligamento: null, vinculo: elegiveis[0].vinculo, mediaVariaveis: 0, primeiraParcelaPaga: 0, rubricas, tabelas });
    expect(c.avos).toBe(11);
    expect(c.integral).toBe(2750);
    expect(c.liquido).toBe(1375);
  });

  it("2ª parcela (dez/2026): 13º de 3.000,00, desconta a 1ª de 1.375,00", () => {
    const c = calcularDecimo({ parcela: 2, ano: 2026, mesDoPagamento: 12, admissao: d("2020-01-01"), desligamento: null, vinculo: elegiveis[0].vinculo, mediaVariaveis: 0, primeiraParcelaPaga: 1375, rubricas, tabelas });
    expect(c.avos).toBe(12);
    expect(c.integral).toBe(3000);
    expect(c.proventos).toBe(3000);
    expect(c.descontos).toBeGreaterThan(1375);
  });

  it("o intermitente não fica sem 13º: recebe 1/12 em cada convocação", () => {
    // 40 h × 20,00 = 800,00; DSR 133,33; 13º = 933,33 ÷ 12 = 77,78.
    const p = pagamentoDaConvocacao(20, { inicio: "2027-06-04", fim: "2027-06-10", horas: 40 });
    expect(p.decimo).toBe(77.78);
  });
});
