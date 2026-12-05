import { beforeEach, describe, expect, it, vi } from "vitest";

// Foto, logo e capa pelo nome do arquivo só do escritório da sessão (BUG-1101, 05/12/2026).

const company = { findFirst: vi.fn() };
const manualPage = { findFirst: vi.fn() };
const user = { findFirst: vi.fn() };
const userTenantAccess = { findUnique: vi.fn() };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ company, manualPage, user, userTenantAccess }) }));

const { donoDoArquivo, imagemDoEscritorio } = await import("./imagensDoEscritorio");

const ctx = { tenantId: "t-a", userId: "u-a" };

beforeEach(() => {
  for (const m of [company.findFirst, manualPage.findFirst, user.findFirst, userTenantAccess.findUnique]) m.mockReset().mockResolvedValue(null);
});

describe("donoDoArquivo", () => {
  it("o id é o nome sem a extensão; nome fora do formato não tem dono", () => {
    expect(donoDoArquivo("abc-123.png")).toBe("abc-123");
    expect(donoDoArquivo("abc-123.webp")).toBe("abc-123");
    expect(donoDoArquivo("../x.png")).toBeNull();
    expect(donoDoArquivo("abc.gif")).toBeNull();
  });
});

describe("imagemDoEscritorio", () => {
  it("logo: a empresa é procurada no escritório da sessão", async () => {
    expect(await imagemDoEscritorio("empresa", "c-b", ctx)).toBe(false);
    expect(company.findFirst.mock.calls[0][0].where).toEqual({ id: "c-b", tenantId: "t-a" });
    company.findFirst.mockResolvedValue({ id: "c-a" });
    expect(await imagemDoEscritorio("empresa", "c-a", ctx)).toBe(true);
  });

  it("capa: a página do manual é procurada no escritório da sessão", async () => {
    expect(await imagemDoEscritorio("capa", "p-b", ctx)).toBe(false);
    expect(manualPage.findFirst.mock.calls[0][0].where).toEqual({ id: "p-b", tenantId: "t-a" });
  });

  it("foto: a própria sempre; a de quem é do escritório ou tem acesso a ele; a de outro escritório não", async () => {
    expect(await imagemDoEscritorio("avatar", "u-a", ctx)).toBe(true);
    expect(user.findFirst).not.toHaveBeenCalled();
    expect(await imagemDoEscritorio("avatar", "u-b", ctx)).toBe(false);
    userTenantAccess.findUnique.mockResolvedValueOnce({ userId: "u-visita" });
    expect(await imagemDoEscritorio("avatar", "u-visita", ctx)).toBe(true);
    user.findFirst.mockResolvedValueOnce({ id: "u-colega" });
    expect(await imagemDoEscritorio("avatar", "u-colega", ctx)).toBe(true);
  });

  it("sem escritório na sessão, nada", async () => {
    expect(await imagemDoEscritorio("empresa", "c-a", { tenantId: "", userId: "u-a" })).toBe(false);
  });
});
