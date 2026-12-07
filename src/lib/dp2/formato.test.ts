import { describe, expect, it } from "vitest";
import { diasDoHolerite } from "./formato";
import { CONVENCAO_DA_CLT, calcularMes } from "./mensal";
import { RUBRICAS_PADRAO, type PapelDaRubrica } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";

describe("dias no cabeçalho do holerite (funcionalidade-763)", () => {
  it("mostra os dias de salário quando são menos que os do mês", () => {
    expect(diasDoHolerite({ diasTrabalhados: 30, diasDeSalario: 28 })).toBe("30 dia(s) no mês, 28 de salário");
    expect(diasDoHolerite({ diasTrabalhados: 30, diasDeSalario: 30 })).toBe("30 dia(s) no mês");
    // Cálculos gravados antes não têm os dias de salário.
    expect(diasDoHolerite({ diasTrabalhados: 15 })).toBe("15 dia(s) no mês");
    expect(diasDoHolerite({})).toBe("30 dia(s) no mês");
  });

  it("o cálculo do mês devolve os dias de salário sem os da suspensão", () => {
    const t = tabelasDaCompetencia("2026-11");
    if (!t.ok) throw new Error("tabelas");
    const porPapel = new Map(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel as PapelDaRubrica, r]));
    const c = calcularMes({
      ano: 2026, mes: 11, admissao: null, desligamento: null, diasDeSuspensao: 2,
      vinculo: { salarioBase: 3000, tipoSalario: "MENSAL", horasMensais: 220, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false },
      eventos: [], rubricas: porPapel, tabelas: t.tabelas, convencao: CONVENCAO_DA_CLT,
      empresa: { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 }, diasUteis: 20, diasDeDescanso: 10,
    });
    expect(c.diasTrabalhados).toBe(30);
    expect(c.diasDeSalario).toBe(28);
    expect(diasDoHolerite(c)).toBe("30 dia(s) no mês, 28 de salário");
  });
});
