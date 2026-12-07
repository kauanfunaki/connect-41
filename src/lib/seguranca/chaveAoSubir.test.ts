import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exigirChaveForteAoSubir } from "./chaveAoSubir";

// O servidor de produção não sobe com a chave dos segredos fraca (MEL-1157).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function espiar() {
  const sair = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  const erro = vi.spyOn(console, "error").mockImplementation(() => {});
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  return { sair, erro, aviso };
}

describe("exigirChaveForteAoSubir", () => {
  it("na produção, com o valor de exemplo ou curta, encerra o processo", () => {
    for (const chave of ["defina-um-segredo-forte", "curta-1234", ""]) {
      vi.stubEnv("SECRETS_ENCRYPTION_KEY", chave);
      const { sair, erro } = espiar();
      exigirChaveForteAoSubir(true);
      expect(sair).toHaveBeenCalledWith(1);
      expect(erro.mock.calls[0]![0]).toMatch(/O servidor não sobe/);
      vi.restoreAllMocks();
    }
  });

  it("fora da produção, só avisa", () => {
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", "curta");
    const { sair, aviso } = espiar();
    exigirChaveForteAoSubir(false);
    expect(sair).not.toHaveBeenCalled();
    expect(aviso).toHaveBeenCalled();
  });

  it("com uma chave forte, segue", () => {
    // Gerada na hora: uma chave escrita no teste seria barrada pelo GitGuardian.
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    const { sair, erro, aviso } = espiar();
    exigirChaveForteAoSubir(true);
    expect(sair).not.toHaveBeenCalled();
    expect(erro).not.toHaveBeenCalled();
    expect(aviso).not.toHaveBeenCalled();
  });
});
