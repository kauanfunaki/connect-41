import { describe, expect, it } from "vitest";
import { CSP_DA_API, cspDasTelas, gerarNonce } from "./csp";

const diretiva = (csp: string, nome: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${nome} `)) ?? "";

describe("CSP das telas (04/12/2026)", () => {
  it("em produção, o script-src aceita só a origem e o nonce: nada de 'unsafe-inline' nem 'unsafe-eval'", () => {
    const s = diretiva(cspDasTelas("abc123", false), "script-src");
    expect(s).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(s).not.toContain("unsafe");
  });

  it("no next dev, o 'unsafe-eval' volta (as pilhas de erro do React)", () => {
    expect(diretiva(cspDasTelas("x", true), "script-src")).toContain("'unsafe-eval'");
    expect(diretiva(cspDasTelas("x", true), "script-src")).not.toContain("'unsafe-inline'");
  });

  it("mantém o que já fechava: moldura, <base>, plugins e formulários", () => {
    const csp = cspDasTelas("x", false);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(diretiva(csp, "connect-src")).toBe("connect-src 'self' https://brasilapi.com.br https://viacep.com.br http://127.0.0.1:47141");
  });

  it("cada requisição tem um nonce diferente, em base64 de 16 bytes", () => {
    const a = gerarNonce();
    const b = gerarNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("a API não aceita script nenhum nem ser emoldurada", () => {
    expect(CSP_DA_API).toContain("default-src 'none'");
    expect(CSP_DA_API).not.toContain("script-src");
    expect(CSP_DA_API).toContain("frame-ancestors 'none'");
  });
});
