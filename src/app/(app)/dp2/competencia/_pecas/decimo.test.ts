import { describe, expect, it } from "vitest";
import { competenciaDoDecimo, MESES_DA_PRIMEIRA_PARCELA } from "./decimo";

describe("parcela do 13º pela janela de abrir (13-1)", () => {
  it("a 2ª parcela é sempre dezembro, qualquer que seja o mês", () => {
    expect(competenciaDoDecimo("DECIMO_2", 2026, 5)).toBe("2026-12");
    expect(competenciaDoDecimo("DECIMO_2", 2027, 12)).toBe("2027-12");
  });

  it("a 1ª parcela é o mês escolhido, de fevereiro a novembro", () => {
    expect(competenciaDoDecimo("DECIMO_1", 2026, 11)).toBe("2026-11");
    expect(competenciaDoDecimo("DECIMO_1", 2026, 2)).toBe("2026-02");
    expect(competenciaDoDecimo("DECIMO_1", 2026, 1)).toBe("2026-02");
    expect(competenciaDoDecimo("DECIMO_1", 2026, 12)).toBe("2026-11");
    expect(MESES_DA_PRIMEIRA_PARCELA[0]).toBe(2);
    expect(MESES_DA_PRIMEIRA_PARCELA.at(-1)).toBe(11);
  });
});
