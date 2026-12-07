import { describe, expect, it } from "vitest";
import { comAsDoEscritorioNoAlto, empresaDaEquipe, rotuloDaEmpresaDoEscritorio } from "./doEscritorio";

describe("empresa do escritório", () => {
  it("vai para o alto do seletor, marcada", () => {
    const empresas = [
      { id: "a", nome: "Alfa Exemplo" },
      { id: "e", nome: "Escritório Exemplo" },
      { id: "z", nome: "Zeta Exemplo" },
    ];
    expect(comAsDoEscritorioNoAlto(empresas, new Set(["e"])).map((e) => e.nome)).toEqual([
      rotuloDaEmpresaDoEscritorio("Escritório Exemplo"),
      "Alfa Exemplo",
      "Zeta Exemplo",
    ]);
    expect(comAsDoEscritorioNoAlto(empresas, new Set())).toEqual(empresas);
  });

  it("o interno sem empresa entra na do escritório só quando há uma", () => {
    expect(empresaDaEquipe(["e"])).toBe("e");
    expect(empresaDaEquipe([])).toBeNull();
    expect(empresaDaEquipe(["e", "f"])).toBeNull();
  });
});
