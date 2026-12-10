import { beforeEach, describe, expect, it, vi } from "vitest";

// A leitura e a gravação dos responsáveis de um setor contratado (09/12/2026,
// MEL-1283): a lista grava a marca e o principal acompanha o primeiro.

const db = vi.hoisted(() => ({
  companyServiceResponsible: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
  companyService: { update: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));

const { marcarResponsavel, responsaveisDasEmpresas } = await import("./responsaveisDoServicoServidor");
type Tx = Parameters<typeof marcarResponsavel>[0];

beforeEach(() => {
  vi.clearAllMocks();
});

const SERVICO = { id: "s1", tenantId: "t1" };

describe("marcarResponsavel", () => {
  it("marcar entra na lista e o principal continua o primeiro", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    const lista = await marcarResponsavel(db as unknown as Tx, SERVICO, "u2", true);
    expect(db.companyServiceResponsible.createMany).toHaveBeenCalledWith({
      data: [{ serviceId: "s1", userId: "u2", tenantId: "t1" }],
      skipDuplicates: true,
    });
    expect(lista).toEqual(["u1", "u2"]);
    expect(db.companyService.update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { responsibleUserId: "u1" } });
  });

  it("tirar o principal passa a coluna para o próximo; tirar o último a esvazia", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValueOnce([{ userId: "u2" }]);
    expect(await marcarResponsavel(db as unknown as Tx, SERVICO, "u1", false)).toEqual(["u2"]);
    expect(db.companyServiceResponsible.deleteMany).toHaveBeenCalledWith({ where: { serviceId: "s1", userId: "u1" } });
    expect(db.companyService.update).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: { responsibleUserId: "u2" } });

    db.companyServiceResponsible.findMany.mockResolvedValueOnce([]);
    expect(await marcarResponsavel(db as unknown as Tx, SERVICO, "u2", false)).toEqual([]);
    expect(db.companyService.update).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: { responsibleUserId: null } });
  });

  it("lê a lista na ordem de entrada", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValue([]);
    await marcarResponsavel(db as unknown as Tx, SERVICO, "u1", true);
    expect(db.companyServiceResponsible.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { serviceId: "s1" }, orderBy: [{ createdAt: "asc" }, { userId: "asc" }] })
    );
  });
});

describe("responsaveisDasEmpresas", () => {
  it("lê só serviço ativo e gente ativa, e agrupa por empresa", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValue([
      { userId: "u1", service: { companyId: "c1", sectorCode: "fiscal" } },
      { userId: "u2", service: { companyId: "c1", sectorCode: "fiscal" } },
      { userId: "u3", service: { companyId: "c2", sectorCode: "dp" } },
    ]);
    const mapa = await responsaveisDasEmpresas("t1", ["c1", "c2"]);
    expect(mapa.get("c1")).toEqual(["u1", "u2"]);
    expect(mapa.get("c2")).toEqual(["u3"]);
    expect(db.companyServiceResponsible.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: "t1", user: { active: true }, service: { companyId: { in: ["c1", "c2"] }, status: "ACTIVE" } },
      })
    );
  });

  it("com setor, filtra o serviço daquele setor", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValue([]);
    await responsaveisDasEmpresas("t1", ["c1"], "dp");
    expect(db.companyServiceResponsible.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ service: { companyId: { in: ["c1"] }, status: "ACTIVE", sectorCode: "dp" } }) })
    );
  });

  it("sem empresa, não lê o banco", async () => {
    expect((await responsaveisDasEmpresas("t1", [])).size).toBe(0);
    expect(db.companyServiceResponsible.findMany).not.toHaveBeenCalled();
  });
});
