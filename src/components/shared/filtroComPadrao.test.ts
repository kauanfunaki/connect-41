import { describe, expect, it } from "vitest";
import { opcoesDoPainel, valorDoCampo } from "./FiltrosDaTela";

// O valor padrão do FiltrosDaTela (02/12/2026, melhoria-994).
const PERIODO = [
  { value: "dia", label: "Dia" },
  { value: "semana", label: "Semana" },
  { value: "mes", label: "Mês" },
  { value: "ano", label: "Ano" },
];

describe("filtro com valor padrão", () => {
  it("o padrão escrito na URL conta como sem filtro", () => {
    expect(valorDoCampo({ padrao: "30" }, "30")).toBe("");
    expect(valorDoCampo({ padrao: "30" }, "90")).toBe("90");
    expect(valorDoCampo({ padrao: "30" }, null)).toBe("");
    expect(valorDoCampo({}, "30")).toBe("30");
  });

  it("com padrão, as opções ficam na ordem natural e o padrão vira o vazio", () => {
    const o = opcoesDoPainel({ padrao: "semana" }, PERIODO);
    expect(o.map((x) => x.label)).toEqual(["Dia", "Semana", "Mês", "Ano"]);
    expect(o.find((x) => x.label === "Semana")?.value).toBe("");
  });

  it("sem padrão, o vazio vem primeiro, como antes", () => {
    const o = opcoesDoPainel({ vazioLabel: "Todos" }, PERIODO);
    expect(o[0]).toEqual({ value: "", label: "Todos" });
    expect(o).toHaveLength(5);
  });
});
