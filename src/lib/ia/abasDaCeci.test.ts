import { describe, expect, it } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";
import { abreACeciSemOModulo, destinoDoEnderecoAntigo, hrefDaAbaDaCeci, lerAbaDaCeci, podeAjustarIa } from "./abasDaCeci";

describe("as abas da tela Ceci", () => {
  it("sem aba ou com aba desconhecida, o Acompanhamento", () => {
    expect(lerAbaDaCeci(undefined)).toBe("acompanhamento");
    expect(lerAbaDaCeci("nada")).toBe("acompanhamento");
    expect(lerAbaDaCeci(["chamadas", "agentes"])).toBe("chamadas");
    expect(lerAbaDaCeci("quem-usa")).toBe("quem-usa");
  });

  it("o endereço de cada aba", () => {
    expect(hrefDaAbaDaCeci("acompanhamento")).toBe("/ceci");
    expect(hrefDaAbaDaCeci("respostas")).toBe("/ceci?aba=respostas");
  });
});

describe("/admin/ia leva à aba correspondente da Ceci", () => {
  it("cada aba de lá na sua; sem aba, os Agentes (a entrada de lá)", () => {
    expect(destinoDoEnderecoAntigo(undefined)).toBe("/ceci?aba=agentes");
    expect(destinoDoEnderecoAntigo("agentes")).toBe("/ceci?aba=agentes");
    expect(destinoDoEnderecoAntigo("respostas")).toBe("/ceci?aba=respostas");
    expect(destinoDoEnderecoAntigo("chamadas")).toBe("/ceci?aba=chamadas");
    expect(destinoDoEnderecoAntigo("publico")).toBe("/ceci?aba=quem-usa");
    expect(destinoDoEnderecoAntigo("toString")).toBe("/ceci?aba=agentes");
  });
});

describe("quem ajusta a IA na tela Ceci", () => {
  it.each(["ADMIN", "SUPER_ADMIN"] as UserRole[])("%s ajusta", (role) => {
    expect(podeAjustarIa(role)).toBe(true);
  });

  it.each(["SECTOR_ADMIN", "SECTOR_USER", "READONLY"] as UserRole[])("%s da Tech só vê", (role) => {
    expect(podeAjustarIa(role)).toBe(false);
  });
});

describe("quem abre a tela Ceci sem o módulo (provisório, 08/12/2026)", () => {
  it.each(["ADMIN", "SUPER_ADMIN"] as UserRole[])("%s abre", (role) => {
    expect(abreACeciSemOModulo(role)).toBe(true);
  });

  it.each(["SECTOR_ADMIN", "SECTOR_USER", "READONLY"] as UserRole[])("%s precisa do módulo", (role) => {
    expect(abreACeciSemOModulo(role)).toBe(false);
  });
});
