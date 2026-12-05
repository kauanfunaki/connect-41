import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChaveDosTokensAusente, cifrarToken, lerToken, tokenCifrado, VARIAVEL_DA_CHAVE } from "./tokensOAuth";

// Tokens do Google e da Microsoft cifrados no banco (MEL-1107, 05/12/2026).

const TOKEN = "token-de-acesso-de-teste-do-vitest";

beforeEach(() => {
  process.env[VARIAVEL_DA_CHAVE] = "chave-de-teste-do-vitest";
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  delete process.env[VARIAVEL_DA_CHAVE];
  vi.restoreAllMocks();
});

describe("cifrarToken / lerToken", () => {
  it("ida e volta, sem o token em claro no valor gravado", () => {
    const gravado = cifrarToken(TOKEN);
    expect(gravado.startsWith("enc1:")).toBe(true);
    expect(gravado).not.toContain(TOKEN);
    expect(tokenCifrado(gravado)).toBe(true);
    expect(lerToken(gravado)).toBe(TOKEN);
  });

  it("cada gravação sai diferente (IV novo) e não cifra duas vezes", () => {
    const a = cifrarToken(TOKEN);
    expect(cifrarToken(TOKEN)).not.toBe(a);
    expect(cifrarToken(a)).toBe(a);
  });

  it("texto puro da linha antiga é lido como está, durante a troca", () => {
    expect(tokenCifrado(TOKEN)).toBe(false);
    expect(lerToken(TOKEN)).toBe(TOKEN);
  });

  it("vazio (Google sem refresh_token) continua vazio", () => {
    expect(cifrarToken("")).toBe("");
    expect(lerToken("")).toBe("");
  });

  it("sem a chave não grava em texto: lança", () => {
    delete process.env[VARIAVEL_DA_CHAVE];
    expect(() => cifrarToken(TOKEN)).toThrow(ChaveDosTokensAusente);
  });

  it("cifrado sem a chave, ou com outra chave, lê null (conta a reconectar)", () => {
    const gravado = cifrarToken(TOKEN);
    delete process.env[VARIAVEL_DA_CHAVE];
    expect(lerToken(gravado)).toBeNull();
    process.env[VARIAVEL_DA_CHAVE] = "outra-chave";
    expect(lerToken(gravado)).toBeNull();
  });

  it("valor adulterado lê null", () => {
    const gravado = cifrarToken(TOKEN);
    const adulterado = gravado.slice(0, -2) + (gravado.endsWith("00") ? "11" : "00");
    expect(lerToken(adulterado)).toBeNull();
  });

  it("os avisos de erro não levam o token", () => {
    const erro = vi.mocked(console.error);
    const gravado = cifrarToken(TOKEN);
    process.env[VARIAVEL_DA_CHAVE] = "outra-chave";
    lerToken(gravado);
    for (const chamada of erro.mock.calls) expect(chamada.join(" ")).not.toContain(TOKEN);
  });
});
