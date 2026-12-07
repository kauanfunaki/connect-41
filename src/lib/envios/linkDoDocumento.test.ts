import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  VALIDADE_PADRAO_EM_DIAS, camposDaLinhaNova, hashDoToken, hashParaProcurar, linkParaEnviar, linkVigente, tokenDoDestinatario,
  validadeEmDias, validoAte,
} from "./linkDoDocumento";

// O link público de documento (MEL-1157, 07/12/2026): o banco guarda só o hash
// do token, o token é refeito do id da linha com a chave dos segredos, e o link
// vence.

beforeEach(() => {
  vi.stubEnv("SECRETS_ENCRYPTION_KEY", "chave-de-teste-dos-links-com-mais-de-32-caracteres");
});
afterEach(() => vi.unstubAllEnvs());

describe("validade", () => {
  it("90 dias por padrão; a variável vale de 1 a 3650 dias", () => {
    expect(VALIDADE_PADRAO_EM_DIAS).toBe(90);
    expect(validadeEmDias(undefined)).toBe(90);
    expect(validadeEmDias("30")).toBe(30);
    expect(validadeEmDias("0")).toBe(90);
    expect(validadeEmDias("4000")).toBe(90);
    expect(validadeEmDias("trinta")).toBe(90);
  });

  it("o prazo conta a partir de agora", () => {
    vi.stubEnv("LINK_DE_DOCUMENTO_VALIDADE_DIAS", "10");
    expect(validoAte(new Date("2026-12-07T12:00:00Z"))).toEqual(new Date("2026-12-17T12:00:00Z"));
  });

  it("vencido não abre; linha antiga ainda sem prazo abre", () => {
    const agora = new Date("2026-12-07T12:00:00Z");
    expect(linkVigente({ expiresAt: new Date("2026-12-07T12:00:01Z") }, agora)).toBe(true);
    expect(linkVigente({ expiresAt: new Date("2026-12-07T12:00:00Z") }, agora)).toBe(false);
    expect(linkVigente({ expiresAt: null }, agora)).toBe(true);
  });
});

describe("o token e o hash", () => {
  it("o token sai do id (o mesmo a cada e-mail) e o banco guarda só o hash dele", () => {
    const linha = camposDaLinhaNova(new Date("2026-12-07T12:00:00Z"));
    const token = tokenDoDestinatario(linha.id);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(linha.tokenHash).toBe(hashDoToken(token));
    expect(linha.tokenHash).not.toBe(token);
    expect(linkParaEnviar(linha.id).token).toBe(token);
    expect(linkParaEnviar(linha.id).dados).toMatchObject({ tokenHash: linha.tokenHash, token: null });
  });

  it("procura só o que tem a forma de um token", () => {
    const token = tokenDoDestinatario("linha-1");
    expect(hashParaProcurar(token)).toBe(hashDoToken(token));
    expect(hashParaProcurar("nao-e-token")).toBeNull();
    expect(hashParaProcurar(token.toUpperCase())).toBeNull();
  });

  it("o hash é o mesmo SHA-256 em hexadecimal do SHA2(token, 256) do MySQL (o boot passa os antigos por lá)", () => {
    // SHA-256 de "abc", conhecido.
    expect(hashDoToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("trocada a chave, o token do próximo e-mail muda", () => {
    const antes = tokenDoDestinatario("linha-1");
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", "outra-chave-de-teste-dos-links-com-mais-de-32-caracteres");
    expect(tokenDoDestinatario("linha-1")).not.toBe(antes);
  });
});
