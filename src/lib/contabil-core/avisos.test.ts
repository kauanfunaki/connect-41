import { describe, expect, test } from "vitest";
import { avisoConfirmado, avisoDeDocumento, avisoDeRegraCurta, documentoConfere } from "./avisos";

describe("avisos que pedem confirmação", () => {
  test("regra com menos de 4 letras ou dígitos avisa", () => {
    expect(avisoDeRegraCurta("TA")).toMatch(/"TA" é curto/);
    expect(avisoDeRegraCurta("PIX")).not.toBeNull();
    expect(avisoDeRegraCurta(" T.A ")).not.toBeNull();
  });

  test("regra com 4 ou mais letras, ou vazia (a validação cuida), não avisa", () => {
    expect(avisoDeRegraCurta("TARIFA")).toBeNull();
    expect(avisoDeRegraCurta("IOF X")).toBeNull();
    expect(avisoDeRegraCurta("")).toBeNull();
  });

  test("a confirmação vem do formulário ou do NEO", () => {
    expect(avisoConfirmado({ confirmarAviso: "on" })).toBe(true);
    expect(avisoConfirmado({ confirmarAviso: true })).toBe(true);
    expect(avisoConfirmado({})).toBe(false);
  });
});

describe("documento da contraparte (09/12/2026)", () => {
  test("CPF e CNPJ com os verificadores certos passam; errados avisam", () => {
    expect(documentoConfere("11444777000161")).toBe(true);
    expect(documentoConfere("52998224725")).toBe(true);
    expect(documentoConfere("11444777000162")).toBe(false);
    expect(documentoConfere("52998224724")).toBe(false);
    expect(documentoConfere("11111111111")).toBe(false);
    expect(avisoDeDocumento("11444777000161")).toBeNull();
    expect(avisoDeDocumento(null)).toBeNull();
    expect(avisoDeDocumento("11.444.777/0001-62")).toContain("O CNPJ 11.444.777/0001-62 não confere");
    expect(avisoDeDocumento("529.982.247-24")).toContain("O CPF");
  });
});

