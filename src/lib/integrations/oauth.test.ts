import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// getValidAccessToken com os tokens cifrados (MEL-1107, 05/12/2026): lê linha
// antiga em texto e a regrava cifrada; renova e grava cifrado; sem a chave não
// grava em texto.

const oAuthAccount = { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ oAuthAccount }) }));
const refreshGoogleToken = vi.fn();
vi.mock("@/lib/integrations/google", () => ({ refreshGoogleToken }));
vi.mock("@/lib/integrations/microsoft", () => ({ refreshMicrosoftToken: vi.fn() }));

const { getValidAccessToken } = await import("./oauth");
const { cifrarToken, lerToken, VARIAVEL_DA_CHAVE } = await import("./tokensOAuth");

const longe = () => new Date(Date.now() + 60 * 60 * 1000);
const vencido = () => new Date(Date.now() - 1000);
const conta = (accessToken: string, refreshToken: string, expiresAt: Date) => ({ id: "acc-1", tenantId: "t-a", userId: "u-a", provider: "GOOGLE", accessToken, refreshToken, expiresAt });

beforeEach(() => {
  process.env[VARIAVEL_DA_CHAVE] = "chave-de-teste-do-vitest";
  for (const m of [oAuthAccount.findFirst, oAuthAccount.update, oAuthAccount.updateMany, refreshGoogleToken]) m.mockReset();
  oAuthAccount.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  delete process.env[VARIAVEL_DA_CHAVE];
  vi.restoreAllMocks();
});

describe("getValidAccessToken com tokens cifrados", () => {
  it("linha cifrada e válida: devolve o token em claro, sem regravar", async () => {
    oAuthAccount.findFirst.mockResolvedValue(conta(cifrarToken("acesso-1"), cifrarToken("renova-1"), longe()));
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBe("acesso-1");
    expect(oAuthAccount.updateMany).not.toHaveBeenCalled();
  });

  it("linha antiga em texto: continua funcionando e é regravada cifrada", async () => {
    oAuthAccount.findFirst.mockResolvedValue(conta("acesso-1", "renova-1", longe()));
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBe("acesso-1");
    const { where, data } = oAuthAccount.updateMany.mock.calls[0][0];
    expect(where).toEqual({ id: "acc-1", accessToken: "acesso-1", refreshToken: "renova-1" });
    expect(data.accessToken).not.toContain("acesso-1");
    expect(lerToken(data.accessToken)).toBe("acesso-1");
    expect(lerToken(data.refreshToken)).toBe("renova-1");
  });

  it("vencido: renova com o refresh em claro e grava cifrado", async () => {
    oAuthAccount.findFirst.mockResolvedValue(conta(cifrarToken("acesso-1"), cifrarToken("renova-1"), vencido()));
    refreshGoogleToken.mockResolvedValue({ access_token: "acesso-2", expires_in: 3600 });
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBe("acesso-2");
    expect(refreshGoogleToken).toHaveBeenCalledWith("renova-1");
    const { data } = oAuthAccount.update.mock.calls[0][0];
    expect(data.accessToken).not.toContain("acesso-2");
    expect(lerToken(data.accessToken)).toBe("acesso-2");
    expect(lerToken(data.refreshToken)).toBe("renova-1");
  });

  it("sem a chave: a linha cifrada vale como conta a reconectar", async () => {
    oAuthAccount.findFirst.mockResolvedValue(conta(cifrarToken("acesso-1"), cifrarToken("renova-1"), longe()));
    delete process.env[VARIAVEL_DA_CHAVE];
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBeNull();
  });

  it("sem a chave: a linha em texto ainda funciona, mas a renovação não grava em texto", async () => {
    delete process.env[VARIAVEL_DA_CHAVE];
    oAuthAccount.findFirst.mockResolvedValue(conta("acesso-1", "renova-1", longe()));
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBe("acesso-1");
    expect(oAuthAccount.updateMany).not.toHaveBeenCalled();

    oAuthAccount.findFirst.mockResolvedValue(conta("acesso-1", "renova-1", vencido()));
    refreshGoogleToken.mockResolvedValue({ access_token: "acesso-2", expires_in: 3600 });
    expect(await getValidAccessToken("t-a", "u-a", "GOOGLE")).toBeNull();
    expect(oAuthAccount.update).not.toHaveBeenCalled();
  });
});
