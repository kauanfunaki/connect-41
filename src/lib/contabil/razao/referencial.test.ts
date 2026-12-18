import { describe, expect, it } from "vitest";
import { copiaDoReferencial, planoReferencialDaEmpresa, referencialValido } from "./referencial";

describe("plano referencial", () => {
  it("código só com números e pontos; vazio limpa", () => {
    expect(referencialValido(" 1.01.01 ")).toBe("1.01.01");
    expect(referencialValido("")).toBe("");
    expect(referencialValido("1.a")).toBeNull();
  });

  it("tipo do plano pelo gravado ou pelo regime", () => {
    expect(planoReferencialDaEmpresa(null, "LUCRO_REAL")).toBe("1");
    expect(planoReferencialDaEmpresa(null, "LUCRO_PRESUMIDO")).toBe("2");
    expect(planoReferencialDaEmpresa("1", "LUCRO_PRESUMIDO")).toBe("1");
    expect(planoReferencialDaEmpresa(null, "SIMPLES_NACIONAL")).toBe("");
  });

  it("cópia de outra empresa casa pela classificação e não sobrescreve", () => {
    const r = copiaDoReferencial(
      [{ id: "o1", classificacao: "1.1.01", analitica: true, referencial: "1.01" }, { id: "o2", classificacao: "1.1.02", analitica: true, referencial: "1.02" }],
      [{ id: "d1", classificacao: "1.1.01", analitica: true, referencial: null }, { id: "d2", classificacao: "1.1.02", analitica: true, referencial: "9.9" }, { id: "d3", classificacao: "1.1.03", analitica: true, referencial: null }, { id: "d4", classificacao: "1.1", analitica: false, referencial: null }],
    );
    expect(r).toEqual({ mudar: [{ id: "d1", referencial: "1.01" }], jaTinham: 1, semPar: 1 });
  });
});
