import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-1401: o Diagnóstico da carteira lê a proposta ganha ligada a uma empresa,
// e nenhuma tela gravava a ligação: ele ficava vazio para sempre.

const m = vi.hoisted(() => ({ empresa: null as { id: string } | null, update: vi.fn(), procurou: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/audit", () => ({ logAudit: async () => {} }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setoresDoModulo: async () => ["comercial"] }));
vi.mock("@/lib/auth/context", async () => ({
  ...(await import("@/lib/auth/papeis")),
  getAuthContext: async () => ({ userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["comercial"], subscriptionReadOnly: false }),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    valoraProposta: { findFirst: async () => ({ id: "p1" }), update: m.update },
    company: {
      findFirst: async (a: unknown) => {
        m.procurou(a);
        return m.empresa;
      },
    },
  }),
}));

const { atualizarProposta } = await import("./actions");
const retorno = { id: "p1", status: "GANHA", motivo: "", precoOferecido: "900,00", precoConcorrente: "" };

beforeEach(() => {
  m.update.mockReset();
  m.procurou.mockReset();
  m.empresa = { id: "e1" };
});

describe("a empresa da proposta", () => {
  it("o retorno grava a empresa escolhida, conferida no escritório da pessoa", async () => {
    expect(await atualizarProposta({ ...retorno, companyId: "e1" })).toEqual({ ok: true });
    expect(m.procurou).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "e1", tenantId: "t1" } }));
    expect(m.update.mock.calls[0]![0].data).toMatchObject({ status: "GANHA", companyId: "e1" });
  });

  it("empresa de outro escritório não entra", async () => {
    m.empresa = null;
    expect(await atualizarProposta({ ...retorno, companyId: "de-fora" })).toEqual({ error: "Empresa não encontrada." });
    expect(m.update).not.toHaveBeenCalled();
  });

  it("“Nenhuma” tira a ligação; sem o campo, ela fica como está", async () => {
    await atualizarProposta({ ...retorno, companyId: "" });
    expect(m.update.mock.calls[0]![0].data.companyId).toBeNull();
    await atualizarProposta(retorno);
    expect(m.update.mock.calls[1]![0].data).not.toHaveProperty("companyId");
  });
});
