import { describe, expect, it } from "vitest";
import { exemploDaQuantidade, horasEmDecimal, rotuloDaQuantidade } from "./quantidade";

describe("campo de quantidade que segue a rubrica (EV4)", () => {
  it("dá o rótulo pela unidade, e Valor para a rubrica lançada por valor", () => {
    expect(rotuloDaQuantidade("horas")).toBe("Horas");
    expect(rotuloDaQuantidade("dias")).toBe("Dias");
    expect(rotuloDaQuantidade("%")).toBe("%");
    expect(rotuloDaQuantidade(null)).toBe("Valor");
    expect(exemploDaQuantidade("horas")).toBe("10:30");
  });

  it("converte as horas digitadas no decimal que a ação lê", () => {
    expect(horasEmDecimal("10:30")).toBe("10,5");
    expect(horasEmDecimal("10h30")).toBe("10,5");
    expect(horasEmDecimal("44:00")).toBe("44");
    expect(horasEmDecimal("0:45")).toBe("0,75");
    expect(horasEmDecimal("10:")).toBe("10");
  });

  it("deixa como veio o que já é número ou o que não se lê, para a ação recusar", () => {
    expect(horasEmDecimal("10,5")).toBe("10,5");
    expect(horasEmDecimal(" 8 ")).toBe("8");
    expect(horasEmDecimal("10:75")).toBe("10:75");
    expect(horasEmDecimal("abc:10")).toBe("abc:10");
  });
});
