import { describe, expect, test } from "vitest";
import { avisoConfirmado, avisoDeRegraCurta } from "./avisos";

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
