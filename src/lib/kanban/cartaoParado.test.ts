import { describe, expect, it } from "vitest";
import { DIAS_PARA_CARTAO_PARADO, diasParado, textoDoParado } from "./cartaoParado";

describe("diasParado", () => {
  it("abaixo de 14 dias na coluna, o cartão não diz nada", () => {
    expect(diasParado(0)).toBeNull();
    expect(diasParado(3)).toBeNull();
    expect(diasParado(DIAS_PARA_CARTAO_PARADO - 1)).toBeNull();
  });

  it("a partir de 14 dias, o selo mostra os dias", () => {
    expect(diasParado(DIAS_PARA_CARTAO_PARADO)).toBe(14);
    expect(diasParado(57)).toBe(57);
  });

  it("na coluna de conclusão o cartão está pronto, não parado", () => {
    expect(diasParado(57, true)).toBeNull();
  });

  it("sem a idade, nada", () => {
    expect(diasParado(undefined)).toBeNull();
    expect(diasParado(null)).toBeNull();
    expect(diasParado(Number.NaN)).toBeNull();
  });
});

describe("textoDoParado", () => {
  it("diz os dias por extenso", () => {
    expect(textoDoParado(57)).toBe("Parada há 57 dias");
    expect(textoDoParado(1)).toBe("Parada há 1 dia");
  });
});
