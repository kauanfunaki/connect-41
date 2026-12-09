import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Os relatórios prontos de 09/12/2026 (MEL-1291) no servidor: a consulta é
// sempre da empresa e do escritório pedidos, e a exportação de empresa fora
// do foco dá 403, como nos outros prontos. Banco e foco simulados.

const m = vi.hoisted(() => ({
  db: {
    fiscalDocument: { findMany: vi.fn() },
    omieEmissao: { findMany: vi.fn() },
    omieGoodsReceipt: { findMany: vi.fn() },
    omieGoodsReceiptRead: { findFirst: vi.fn() },
    financeCategory: { findMany: vi.fn() },
    company: { findFirst: vi.fn() },
  },
  noFoco: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/auth/context", async (original) => ({
  ...(await original<typeof import("@/lib/auth/context")>()),
  getAuthContext: async () => ({ tenantId: "t-1", userId: "u-1", role: "ADMIN", sectorIds: [] }),
  canViewSector: () => true,
}));
vi.mock("@/lib/modules", () => ({ setoresDoModulo: async () => ["s-1"], isModuleEnabled: async () => true }));
vi.mock("@/lib/empresas/focoServidor", () => ({ leituraNoFoco: m.noFoco }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));

const { notasEmitidasDoRelatorio } = await import("./notasEmitidasServidor");
const { notasDeCompraDoRelatorio } = await import("@/lib/integracoes/omie/recebimentosServidor");
const rotas = {
  "faturamento-das-notas": await import("@/app/(app)/tabela-dinamica/faturamento-das-notas/exportar/route"),
  "notas-de-compra": await import("@/app/(app)/tabela-dinamica/notas-de-compra/exportar/route"),
  "produtos-e-estoque": await import("@/app/(app)/tabela-dinamica/produtos-e-estoque/exportar/route"),
};

beforeEach(() => {
  vi.clearAllMocks();
  m.db.fiscalDocument.findMany.mockResolvedValue([]);
  m.db.omieEmissao.findMany.mockResolvedValue([]);
  m.db.omieGoodsReceipt.findMany.mockResolvedValue([]);
  m.db.omieGoodsReceiptRead.findFirst.mockResolvedValue(null);
  m.db.financeCategory.findMany.mockResolvedValue([]);
});

describe("recorte por empresa", () => {
  it("as notas emitidas: só da empresa e do escritório, pela emissão em dias de São Paulo", async () => {
    await notasEmitidasDoRelatorio({ tenantId: "t-1", companyId: "c-1", cnpj: "11.222.333/0001-81", de: "2026-11-01", ate: "2026-11-30", tipo: null });
    const where = m.db.fiscalDocument.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ tenantId: "t-1", companyId: "c-1", issuerDocument: "11222333000181", removedAtOrigin: false });
    expect(where.issuedAt.gte.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(where.issuedAt.lt.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(m.db.omieEmissao.findMany.mock.calls[0]![0].where).toMatchObject({ tenantId: "t-1", companyId: "c-1", fiscalDocumentId: null });
  });

  it("só NF-e: as emissões de NFS-e do Connect nem são lidas", async () => {
    await notasEmitidasDoRelatorio({ tenantId: "t-1", companyId: "c-1", cnpj: "11222333000181", de: "2026-11-01", ate: "2026-11-30", tipo: "NFE" });
    expect(m.db.omieEmissao.findMany).not.toHaveBeenCalled();
  });

  it("as notas de compra: só da empresa e do escritório, de toda situação", async () => {
    await notasDeCompraDoRelatorio("t-1", "c-1", "2026-01-01", "2026-12-31");
    const where = m.db.omieGoodsReceipt.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ tenantId: "t-1", companyId: "c-1" });
    expect(where.status).toBeUndefined();
  });
});

describe("exportação de empresa fora do foco", () => {
  for (const [nome, rota] of Object.entries(rotas)) {
    it(`${nome}: 403, sem ler nada`, async () => {
      m.noFoco.mockResolvedValue({ ok: false, erro: "A empresa não está no seu foco." });
      const r = await rota.GET(new NextRequest(`http://localhost/tabela-dinamica/${nome}/exportar?empresa=c-fora`));
      expect(r.status).toBe(403);
      expect(m.db.fiscalDocument.findMany).not.toHaveBeenCalled();
      expect(m.db.omieGoodsReceipt.findMany).not.toHaveBeenCalled();
      expect(m.logAudit).not.toHaveBeenCalled();
    });

    it(`${nome}: sem empresa, 400`, async () => {
      const r = await rota.GET(new NextRequest(`http://localhost/tabela-dinamica/${nome}/exportar`));
      expect(r.status).toBe(400);
    });
  }
});
