import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Backfill dos tokens OAuth em texto (MEL-1107, 05/12/2026).

const oAuthAccount = { findMany: vi.fn(), updateMany: vi.fn() };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ oAuthAccount }) }));

const { cifrarTokensAntigos } = await import("./cifrarTokensAntigos");
const { cifrarToken, lerToken, VARIAVEL_DA_CHAVE } = await import("./tokensOAuth");

beforeEach(() => {
  process.env[VARIAVEL_DA_CHAVE] = "chave-de-teste-do-vitest";
  oAuthAccount.updateMany.mockReset().mockResolvedValue({ count: 1 });
  oAuthAccount.findMany.mockReset().mockResolvedValue([
    { id: "a", accessToken: "acesso-a", refreshToken: "renova-a" },
    { id: "b", accessToken: cifrarToken("acesso-b"), refreshToken: cifrarToken("renova-b") },
    { id: "c", accessToken: cifrarToken("acesso-c"), refreshToken: "" },
  ]);
});
afterEach(() => {
  delete process.env[VARIAVEL_DA_CHAVE];
});

describe("cifrarTokensAntigos", () => {
  it("sem aplicar, só conta as linhas em texto", async () => {
    expect(await cifrarTokensAntigos({ aplicar: false })).toEqual({ emTexto: 1, cifradas: 0, puladas: 0, semChave: false });
    expect(oAuthAccount.updateMany).not.toHaveBeenCalled();
  });

  it("aplicando, cifra só a linha em texto, presa ao valor lido", async () => {
    expect(await cifrarTokensAntigos({ aplicar: true })).toMatchObject({ emTexto: 1, cifradas: 1, puladas: 0 });
    expect(oAuthAccount.updateMany).toHaveBeenCalledTimes(1);
    const { where, data } = oAuthAccount.updateMany.mock.calls[0][0];
    expect(where).toEqual({ id: "a", accessToken: "acesso-a", refreshToken: "renova-a" });
    expect(lerToken(data.accessToken)).toBe("acesso-a");
    expect(lerToken(data.refreshToken)).toBe("renova-a");
    expect(JSON.stringify(data)).not.toContain("acesso-a");
  });

  it("linha que mudou no meio-tempo fica para a próxima", async () => {
    oAuthAccount.updateMany.mockResolvedValue({ count: 0 });
    expect(await cifrarTokensAntigos({ aplicar: true })).toMatchObject({ cifradas: 0, puladas: 1 });
  });

  it("sem a chave, não grava nada", async () => {
    delete process.env[VARIAVEL_DA_CHAVE];
    expect(await cifrarTokensAntigos({ aplicar: true })).toEqual({ emTexto: 1, cifradas: 0, puladas: 0, semChave: true });
    expect(oAuthAccount.updateMany).not.toHaveBeenCalled();
  });
});
