import { beforeEach, describe, expect, it, vi } from "vitest";

// A ação "Compartilhar com outros setores" do Apoio (16/12/2026, FUN-1369).
const prisma = {
  bpoCredential: { findFirst: vi.fn() },
  flowFolder: { findFirst: vi.fn() },
  manualDocument: { findFirst: vi.fn() },
  apoioCompartilhamento: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(async (l: unknown[]) => l),
};
let ctx: Record<string, unknown>;
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ctx }));
const auditoria = vi.hoisted(() => ({ logAudit: vi.fn() }));
vi.mock("@/lib/audit", () => auditoria);
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/sectors", () => ({
  getSectorMaps: async () => ({ labels: { FISCAL: "Fiscal", DP: "DP", CONTABIL: "Contábil" }, options: ["FISCAL", "DP", "CONTABIL"].map((value) => ({ value, label: value, color: "" })) }),
  sectorLabel: (l: Record<string, string>, c: string) => l[c] ?? c,
}));

const { compartilharNoApoio } = await import("./compartilhar-actions");

beforeEach(() => {
  vi.clearAllMocks();
  ctx = { tenantId: "t1", userId: "u1", role: "SECTOR_ADMIN", sectors: ["FISCAL"], subscriptionReadOnly: false };
  prisma.flowFolder.findFirst.mockResolvedValue({ title: "Admissão", sectorCode: "FISCAL", compartilhamentos: [{ sectorCode: "DP" }] });
});

describe("compartilharNoApoio", () => {
  it("troca a lista inteira e registra quem entrou e quem saiu", async () => {
    expect(await compartilharNoApoio("fluxos", "p1", ["CONTABIL", "FISCAL", "INVENTADO"])).toEqual({ ok: true });
    expect(prisma.flowFolder.findFirst.mock.calls[0][0].where).toEqual({ id: "p1", tenantId: "t1" });
    expect(prisma.apoioCompartilhamento.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", flowFolderId: "p1", sectorCode: { in: ["DP"] } } });
    expect(prisma.apoioCompartilhamento.createMany).toHaveBeenCalledWith({ data: [{ tenantId: "t1", sectorCode: "CONTABIL", flowFolderId: "p1" }], skipDuplicates: true });
    expect(auditoria.logAudit.mock.calls[0][0]).toMatchObject({ action: "apoio.compartilhar", metadata: { compartilhadoCom: ["Contábil"], deixouDeCompartilharCom: ["DP"] } });
  });

  it("colaborador do dono e coordenação de quem recebe não compartilham", async () => {
    ctx.role = "SECTOR_USER";
    expect(await compartilharNoApoio("fluxos", "p1", [])).toHaveProperty("error");
    ctx = { ...ctx, role: "SECTOR_ADMIN", sectors: ["DP"] };
    expect(await compartilharNoApoio("fluxos", "p1", [])).toHaveProperty("error");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("senha pessoal não se compartilha", async () => {
    prisma.bpoCredential.findFirst.mockResolvedValue({ title: "e-CAC", sectorCode: "FISCAL", visibility: "PESSOAL", createdById: "u1", restrictions: [], compartilhamentos: [] });
    expect(await compartilharNoApoio("senha", "c1", ["DP"])).toHaveProperty("error");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
