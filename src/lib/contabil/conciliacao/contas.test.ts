import { describe, expect, it } from "vitest";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { centavosComSinal, diferenca, totaisDasContas, type ContaConciliada } from "./contas";

const c = (saldoRazao: number, valorSuporte: number): ContaConciliada => ({ id: "x", conta: "1", descricao: "Banco", saldoRazao, valorSuporte, suporte: null, observacao: null });

describe("outras contas patrimoniais", () => {
  it("diferença é Razão menos suporte", () => {
    expect(diferenca(c(10000, 9000))).toBe(1000);
    expect(diferenca(c(-500, -500))).toBe(0);
  });

  it("totais", () => {
    expect(totaisDasContas([c(100, 100), c(100, 90), c(0, 5)])).toEqual({ contas: 3, conciliadas: 1, comDiferenca: 2, diferencaAbsoluta: 15 });
  });

  it("valor com sinal", () => {
    expect(centavosComSinal("-1.234,56", centavosDeTexto)).toBe(-123456);
    expect(centavosComSinal("10", centavosDeTexto)).toBe(1000);
    expect(centavosComSinal("", centavosDeTexto)).toBeNull();
    expect(centavosComSinal("abc", centavosDeTexto)).toBeNull();
  });
});
