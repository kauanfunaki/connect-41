import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-1401: numa base com filiais, a fila da Cobrança lia só a primeira empresa
// do grupo, e o vencido das outras sumia sem aviso.

const m = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    financeEntry: { findMany: m.findMany },
    collectionReminderConfig: { findUnique: async () => null },
    collectionReminderOptOut: { findMany: async () => [] },
    company: { findMany: async () => [] },
  }),
}));

const { filaDeCobranca } = await import("./consultas");
const AGORA = new Date("2026-12-16T15:00:00Z");
const onde = () => m.findMany.mock.calls[0]![0].where as { tenantId: string; companyId?: unknown };

beforeEach(() => {
  m.findMany.mockReset();
  m.findMany.mockResolvedValue([]);
});

describe("o escopo da fila de cobrança", () => {
  it("na base inteira, lê a matriz e todas as filiais", async () => {
    await filaDeCobranca("t1", { empresaIds: ["matriz", "filial-1", "filial-2"] }, AGORA);
    expect(onde()).toMatchObject({ tenantId: "t1", companyId: { in: ["matriz", "filial-1", "filial-2"] } });
  });

  it("os perdidos também", async () => {
    await filaDeCobranca("t1", { empresaIds: ["matriz", "filial-1"], situacao: "PERDA" }, AGORA);
    expect(onde()).toMatchObject({ companyId: { in: ["matriz", "filial-1"] } });
  });

  it("sem empresa escolhida, o escritório inteiro", async () => {
    await filaDeCobranca("t1", { empresaIds: null }, AGORA);
    expect(onde().tenantId).toBe("t1");
    expect(onde()).not.toHaveProperty("companyId");
  });
});
