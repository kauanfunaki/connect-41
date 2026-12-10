import { describe, expect, it } from "vitest";
import { etapaDaUrl, hrefDaFolha } from "./enderecos";

describe("etapas da folha (CD1: Lançar · Conferir · Fechar)", () => {
  it("leva os links antigos para a etapa nova", () => {
    expect(etapaDaUrl("abrir", false)).toBe("lancar");
    expect(etapaDaUrl("eventos", true)).toBe("lancar");
    expect(etapaDaUrl("calcular", true)).toBe("conferir");
    expect(etapaDaUrl("calcular", false)).toBe("lancar");
  });

  it("aceita as etapas de hoje e recusa o resto", () => {
    expect(etapaDaUrl("lancar", false)).toBe("lancar");
    expect(etapaDaUrl("conferir", true)).toBe("conferir");
    expect(etapaDaUrl("fechar", true)).toBe("fechar");
    expect(etapaDaUrl(undefined, true)).toBeNull();
    expect(etapaDaUrl("outra", true)).toBeNull();
  });

  it("monta o endereço só com os parâmetros preenchidos", () => {
    expect(hrefDaFolha("c1", {})).toBe("/dp2/competencia/c1");
    expect(hrefDaFolha("c1", { etapa: "conferir", holerite: "p1", janela: undefined, busca: "" })).toBe("/dp2/competencia/c1?etapa=conferir&holerite=p1");
  });
});
