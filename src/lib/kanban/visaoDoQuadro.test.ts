import { describe, expect, it } from "vitest";
import { ehVisaoDoQuadro, visaoDoSetor } from "./visaoDoQuadro";

describe("visão dos quadros do setor", () => {
  it("setor sem escolha abre em Lista, como antes", () => {
    expect(visaoDoSetor(null)).toBe("LIST");
    expect(visaoDoSetor(undefined)).toBe("LIST");
  });

  it("a escolha gravada vale", () => {
    expect(visaoDoSetor("KANBAN")).toBe("KANBAN");
    expect(visaoDoSetor("LIST")).toBe("LIST");
  });

  it("valor fora da lista conta como Lista e não passa na conferência", () => {
    expect(visaoDoSetor("kanban")).toBe("LIST");
    expect(ehVisaoDoQuadro("BOARD")).toBe(false);
    expect(ehVisaoDoQuadro(1)).toBe(false);
    expect(ehVisaoDoQuadro("KANBAN")).toBe(true);
  });
});
