import { describe, it, expect, beforeAll } from "vitest";
import { encryptSecret, decryptSecret, encryptWithSecret, decryptWithSecret } from "./crypto";

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = "test-secret-key-only-for-vitest";
});

describe("crypto (encryptSecret/decryptSecret)", () => {
  it("round-trip: decripta de volta o texto original", () => {
    const original = "minha-senha-smtp-super-secreta";
    const encrypted = encryptSecret(original);
    expect(decryptSecret(encrypted)).toBe(original);
  });

  it("nunca grava o texto original em claro no payload criptografado", () => {
    const original = "senha-secreta-123";
    const encrypted = encryptSecret(original);
    expect(encrypted).not.toContain(original);
  });

  it("gera IVs diferentes a cada chamada (payloads distintos para o mesmo texto)", () => {
    const original = "mesma-senha";
    expect(encryptSecret(original)).not.toBe(encryptSecret(original));
  });

  it("rejeita payload malformado", () => {
    expect(() => decryptSecret("payload-sem-o-formato-esperado")).toThrow();
  });

  it("rejeita tag de autenticação truncada (MEL-1032)", () => {
    const [iv, tag, dados] = encryptSecret("segredo-do-tenant").split(":");
    // 4 bytes da tag de 16: sem o tamanho fixo, o GCM aceitaria conferir só isso.
    expect(() => decryptSecret(`${iv}:${tag.slice(0, 8)}:${dados}`)).toThrow();
  });

  it("rejeita payload com a tag adulterada", () => {
    const [iv, tag, dados] = encryptSecret("segredo-do-tenant").split(":");
    const outraTag = (tag[0] === "0" ? "1" : "0") + tag.slice(1);
    expect(() => decryptSecret(`${iv}:${outraTag}:${dados}`)).toThrow();
  });
});

describe("crypto com segredo e sal próprios (MEL-1107)", () => {
  it("ida e volta; outro sal ou outro segredo não abre", () => {
    const cifrado = encryptWithSecret("token-de-teste", "segredo-a", "sal-a");
    expect(decryptWithSecret(cifrado, "segredo-a", "sal-a")).toBe("token-de-teste");
    expect(() => decryptWithSecret(cifrado, "segredo-a", "sal-b")).toThrow();
    expect(() => decryptWithSecret(cifrado, "segredo-b", "sal-a")).toThrow();
  });

  it("o cifrado com o sal dos tokens não abre pela SECRETS_ENCRYPTION_KEY", () => {
    const segredo = process.env.SECRETS_ENCRYPTION_KEY!;
    expect(() => decryptSecret(encryptWithSecret("x", segredo, "connect41-oauth-tokens"))).toThrow();
  });
});
