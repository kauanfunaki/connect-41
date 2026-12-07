import { randomBytes } from "node:crypto";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import {
  encryptSecret, decryptSecret, encryptWithSecret, decryptWithSecret, ChaveDosSegredosErrada, cifradoComAChaveAtual,
  codigoDerivado, idDaChaveAtual, pareceCifrado, problemaDaChaveDosSegredos,
} from "./crypto";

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
    // O cifrado novo é "k2:<id>:<iv>:<tag>:<dados>"; aqui, sem o "k2:<id>:" (o formato antigo).
    const [, , iv, tag, dados] = encryptSecret("segredo-do-tenant").split(":");
    // 4 bytes da tag de 16: sem o tamanho fixo, o GCM aceitaria conferir só isso.
    expect(() => decryptSecret(`${iv}:${tag.slice(0, 8)}:${dados}`)).toThrow();
  });

  it("rejeita payload com a tag adulterada", () => {
    const [k, id, iv, tag, dados] = encryptSecret("segredo-do-tenant").split(":");
    const outraTag = (tag[0] === "0" ? "1" : "0") + tag.slice(1);
    expect(() => decryptSecret(`${k}:${id}:${iv}:${outraTag}:${dados}`)).toThrow(ChaveDosSegredosErrada);
  });
});

describe("o id da chave e a troca da chave (MEL-1157)", () => {
  const CHAVE_A = "chave-a-de-teste-com-mais-de-32-caracteres-xyz";
  const CHAVE_B = "chave-b-de-teste-com-mais-de-32-caracteres-xyz";
  /** O formato de antes de 07/12/2026: o mesmo AES-GCM, sem o "k2:<id>:". */
  const cifradoAntigo = (texto: string, chave: string) => encryptWithSecret(texto, chave, "connect41-tenant-secrets");

  afterEach(() => vi.unstubAllEnvs());

  it("o cifrado novo leva o id da chave atual, e o mesmo texto não se repete", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const cifrado = encryptSecret("senha-smtp");
    expect(cifrado).toMatch(new RegExp(`^k2:${idDaChaveAtual()}:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$`));
    expect(cifradoComAChaveAtual(cifrado)).toBe(true);
    expect(pareceCifrado(cifrado)).toBe(true);
    expect(cifrado).not.toContain("senha-smtp");
  });

  it("o formato antigo (sem id) continua abrindo com a chave atual", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const antigo = cifradoAntigo("config-antiga", CHAVE_A);
    expect(pareceCifrado(antigo)).toBe(true);
    expect(cifradoComAChaveAtual(antigo)).toBe(false);
    expect(decryptSecret(antigo)).toBe("config-antiga");
  });

  it("trocada a chave, a anterior abre o que ela cifrou (novo e antigo), e o recifrado passa para a atual", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const novoComA = encryptSecret("segredo-1");
    const antigoComA = cifradoAntigo("segredo-2", CHAVE_A);
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_B);
    vi.stubEnv("SECRETS_ENCRYPTION_KEY_PREVIOUS", CHAVE_A);
    expect(decryptSecret(novoComA)).toBe("segredo-1");
    expect(decryptSecret(antigoComA)).toBe("segredo-2");
    expect(cifradoComAChaveAtual(novoComA)).toBe(false);
    const recifrado = encryptSecret(decryptSecret(novoComA));
    expect(cifradoComAChaveAtual(recifrado)).toBe(true);
    // Sem a anterior, o recifrado continua abrindo; o de antes, não.
    vi.stubEnv("SECRETS_ENCRYPTION_KEY_PREVIOUS", "");
    expect(decryptSecret(recifrado)).toBe("segredo-1");
    expect(() => decryptSecret(novoComA)).toThrow(ChaveDosSegredosErrada);
    expect(() => decryptSecret(antigoComA)).toThrow(ChaveDosSegredosErrada);
  });

  it("a chave errada falha com ChaveDosSegredosErrada, e o formato quebrado com erro de formato", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const cifrado = encryptSecret("x");
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_B);
    expect(() => decryptSecret(cifrado)).toThrow(/não está configurada/);
    expect(() => decryptSecret("k2:abc")).toThrow(/formato inválido/);
    expect(() => decryptSecret("texto-qualquer")).toThrow(/formato inválido/);
  });

  it("o código derivado é o mesmo para o mesmo valor e muda com a chave", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const a = codigoDerivado("link-de-documento", "linha-1");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(codigoDerivado("link-de-documento", "linha-1")).toBe(a);
    expect(codigoDerivado("link-de-documento", "linha-2")).not.toBe(a);
    expect(codigoDerivado("outro-uso", "linha-1")).not.toBe(a);
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_B);
    expect(codigoDerivado("link-de-documento", "linha-1")).not.toBe(a);
  });
});

describe("a força da chave (MEL-1157)", () => {
  it("recusa ausente, o valor de exemplo, curta e de pouca variedade", () => {
    expect(problemaDaChaveDosSegredos("")).toMatch(/não configurada/);
    expect(problemaDaChaveDosSegredos("defina-um-segredo-forte")).toMatch(/valor de exemplo/);
    expect(problemaDaChaveDosSegredos("curta-demais-1234567890")).toMatch(/23 caracteres/);
    expect(problemaDaChaveDosSegredos("a".repeat(40))).toMatch(/variedade/);
  });

  it("aceita uma aleatória de 32 ou mais (a do CI também)", () => {
    expect(problemaDaChaveDosSegredos(randomBytes(32).toString("base64"))).toBeNull();
    expect(problemaDaChaveDosSegredos("connect-ci-encryption-key-not-for-production")).toBeNull();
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
