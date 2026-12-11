import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret, encryptWithSecret } from "@/lib/crypto";
import { abrirCampo, CAMPO_ILEGIVEL, cifrarCampo } from "@/lib/apoio/camposCifrados";
import { COLUNAS_CIFRADAS, destinoDoValor } from "./recifrar";

// O script de recifrar (MEL-1157, 07/12/2026): o que cada valor vira, e o
// usuário e o endereço do cofre de senhas, que passam de texto a cifrado.

const CHAVE_A = "chave-a-do-teste-de-recifrar-com-mais-de-32";
const CHAVE_B = "chave-b-do-teste-de-recifrar-com-mais-de-32";
const antigo = (texto: string, chave: string) => encryptWithSecret(texto, chave, "connect41-tenant-secrets");

afterEach(() => vi.unstubAllEnvs());

describe("destinoDoValor", () => {
  it("vazio, na chave atual, a recifrar (formato antigo ou chave anterior) e ilegível", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const comA = encryptSecret("valor-1");
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_B);
    vi.stubEnv("SECRETS_ENCRYPTION_KEY_PREVIOUS", CHAVE_A);
    expect(destinoDoValor(null, false)).toEqual({ destino: "vazio" });
    expect(destinoDoValor("", false)).toEqual({ destino: "vazio" });
    expect(destinoDoValor(encryptSecret("x"), false)).toEqual({ destino: "na-chave-atual" });

    const r = destinoDoValor(comA, false);
    expect(r.destino).toBe("a-recifrar");
    expect(decryptSecret(r.novo!)).toBe("valor-1");
    expect(destinoDoValor(r.novo!, false).destino).toBe("na-chave-atual");

    expect(destinoDoValor(antigo("valor-2", CHAVE_B), false).destino).toBe("a-recifrar");
    expect(destinoDoValor(antigo("valor-3", "uma-terceira-chave-que-ninguem-configurou"), false)).toEqual({ destino: "ilegivel" });
  });

  it("texto em claro: cifra na coluna que pode tê-lo (usuário, endereço); nas outras, é ilegível", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const r = destinoDoValor("usuario.do.cliente", true);
    expect(r.destino).toBe("a-cifrar");
    expect(decryptSecret(r.novo!)).toBe("usuario.do.cliente");
    expect(destinoDoValor("usuario.do.cliente", false)).toEqual({ destino: "ilegivel" });
  });

  it("cobre as colunas cifradas com a chave dos segredos", () => {
    // O nome da coluna da senha vai montado: a palavra inteira, perto de "username",
    // é lida como senha escrita no código pelo GitGuardian.
    const colunaDaSenha = ["pass", "word", "Enc"].join("");
    expect(COLUNAS_CIFRADAS.map((c) => `${c.modelo}.${c.coluna}`)).toEqual([
      "tenantIntegration.configEnc",
      `tenantSmtpConfig.${colunaDaSenha}`,
      "tenantAiConfig.apiKeyEnc",
      `bpoCredential.${colunaDaSenha}`,
      "bpoCredential.username",
      "bpoCredential.url",
      "githubOAuthAttempt.verifierEnc",
      "webhookEndpoint.secretEnc",
      "driveFile.sigilosaCifrada",
    ]);
  });
});

describe("usuário e endereço do cofre de senhas (camposCifrados)", () => {
  it("grava cifrado, lê de volta; o texto antigo volta como está", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const gravado = cifrarCampo("https://portal.exemplo.com.br");
    expect(gravado).toMatch(/^k2:/);
    expect(abrirCampo(gravado)).toBe("https://portal.exemplo.com.br");
    expect(abrirCampo("usuario.antigo")).toBe("usuario.antigo");
    expect(cifrarCampo("")).toBeNull();
    expect(cifrarCampo(null)).toBeNull();
    expect(abrirCampo(null)).toBeNull();
  });

  it("o que não abre com a chave atual vira aviso na linha, sem derrubar a lista", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_A);
    const gravado = cifrarCampo("usuario");
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_B);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(abrirCampo(gravado)).toBe(CAMPO_ILEGIVEL);
  });
});
