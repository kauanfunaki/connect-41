import { describe, expect, it } from "vitest";
import { dadosDoHonorario } from "./contratante";

describe("dadosDoHonorario (campos do honorário no termo)", () => {
  it("escreve o valor, a data e o reajuste como saem no termo", () => {
    const d = dadosDoHonorario({ valor: 1048.3, desde: "2027-03-01", indice: "IPCA", percentual: 4.83 });
    expect(d.VALOR_HONORARIO.replace(/\s/g, " ")).toBe("R$ 1.048,30");
    expect(d.VIGENCIA_HONORARIO).toBe("01/03/2027");
    expect(d.INDICE_REAJUSTE).toBe("IPCA");
    expect(d.PERCENTUAL_REAJUSTE).toBe("4,83%");
  });

  it("valor sem reajuste deixa índice e percentual em branco", () => {
    const d = dadosDoHonorario({ valor: 900, desde: "2026-10-05", indice: null, percentual: null });
    expect(d.INDICE_REAJUSTE).toBe("");
    expect(d.PERCENTUAL_REAJUSTE).toBe("");
  });

  it("sem contrato, tudo em branco", () => {
    expect(Object.values(dadosDoHonorario(null)).every((v) => v === "")).toBe(true);
  });
});
