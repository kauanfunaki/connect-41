import { describe, expect, it } from "vitest";
import { abreDiaNovo, diaDaConversa, horaDaConversa } from "./dias";

describe("o tempo nas conversas", () => {
  it("dia e hora no fuso de São Paulo", () => {
    // 02:30 em UTC ainda é o dia anterior em São Paulo (UTC-3).
    const d = new Date("2026-12-04T02:30:00Z");
    expect(diaDaConversa(d)).toBe("03/12/2026");
    expect(horaDaConversa(d)).toBe("23:30");
    expect(horaDaConversa("2026-12-04T12:40:00Z")).toBe("09:40");
  });

  it("a primeira mensagem e a de outro dia abrem o separador", () => {
    expect(abreDiaNovo("2026-12-03T12:00:00Z", null)).toBe(true);
    expect(abreDiaNovo("2026-12-03T20:00:00Z", "2026-12-03T12:00:00Z")).toBe(false);
    expect(abreDiaNovo("2026-12-04T12:00:00Z", "2026-12-03T12:00:00Z")).toBe(true);
    // Mesmo dia em São Paulo, dias diferentes em UTC.
    expect(abreDiaNovo(new Date("2026-12-04T02:00:00Z"), new Date("2026-12-03T15:00:00Z"))).toBe(false);
  });
});
