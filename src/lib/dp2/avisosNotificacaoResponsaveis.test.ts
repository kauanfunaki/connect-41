import { beforeEach, describe, expect, it, vi } from "vitest";

// Os avisos do DP no sino vão para todos os responsáveis do DP no serviço da
// empresa (09/12/2026, MEL-1283, escolha 1.2); sem nenhum, o responsável da
// empresa; sem ele, o setor DP.

const db = vi.hoisted(() => ({
  dp2Vinculo: { findMany: vi.fn() },
  company: { findMany: vi.fn() },
  companyServiceResponsible: { findMany: vi.fn() },
}));
const avisos = vi.hoisted(() => ({ notifyUser: vi.fn(), notifySector: vi.fn() }));
const dp = vi.hoisted(() => ({ avisosDasEmpresas: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/notifications", () => avisos);
vi.mock("./servidor", () => dp);

const { notificarAvisosDoDp2, destinatariosDoAvisoDoDp } = await import("./avisosNotificacao");

const aviso = (companyId: string, personId: string) => ({
  companyId,
  personId,
  tipo: "ASO_PERIODICO",
  nome: "Joana",
  data: "2026-12-20",
  vencido: false,
  texto: "",
});

beforeEach(() => {
  vi.clearAllMocks();
  db.dp2Vinculo.findMany.mockResolvedValue([{ companyId: "c1" }, { companyId: "c2" }, { companyId: "c3" }]);
  db.company.findMany.mockResolvedValue([
    { id: "c1", name: "Padaria", displayName: null, responsibleUserId: "u9" },
    { id: "c2", name: "Mercado", displayName: null, responsibleUserId: "u8" },
    { id: "c3", name: "Oficina", displayName: null, responsibleUserId: null },
  ]);
});

describe("destinatariosDoAvisoDoDp", () => {
  it("todos os do DP; sem eles, o da empresa; sem ninguém, vazio", () => {
    expect(destinatariosDoAvisoDoDp(["u1", "u2"], "u9")).toEqual(["u1", "u2"]);
    expect(destinatariosDoAvisoDoDp([], "u9")).toEqual(["u9"]);
    expect(destinatariosDoAvisoDoDp([], null)).toEqual([]);
  });
});

describe("notificarAvisosDoDp2", () => {
  it("cada aviso vai para todos os responsáveis do DP da empresa", async () => {
    dp.avisosDasEmpresas.mockResolvedValue([aviso("c1", "p1"), aviso("c2", "p2"), aviso("c3", "p3")]);
    db.companyServiceResponsible.findMany.mockResolvedValue([
      { userId: "u1", service: { companyId: "c1", sectorCode: "dp" } },
      { userId: "u2", service: { companyId: "c1", sectorCode: "dp" } },
    ]);
    const enviados = await notificarAvisosDoDp2("t1", "2026-12-09", async () => true);
    expect(enviados).toBe(3);
    const porPessoa = avisos.notifyUser.mock.calls.map((c) => [c[0], c[1].entityId]);
    expect(porPessoa).toEqual([
      ["u1", "p1"],
      ["u2", "p1"],
      ["u8", "p2"],
    ]);
    expect(avisos.notifySector).toHaveBeenCalledTimes(1);
    expect(avisos.notifySector).toHaveBeenCalledWith("dp", expect.objectContaining({ entityId: "p3" }));
    // A leitura é a do serviço do DP, só.
    expect(db.companyServiceResponsible.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ service: expect.objectContaining({ sectorCode: "dp" }) }) })
    );
  });

  it("aviso já disparado não sai de novo", async () => {
    dp.avisosDasEmpresas.mockResolvedValue([aviso("c1", "p1")]);
    db.companyServiceResponsible.findMany.mockResolvedValue([{ userId: "u1", service: { companyId: "c1", sectorCode: "dp" } }]);
    expect(await notificarAvisosDoDp2("t1", "2026-12-09", async () => false)).toBe(0);
    expect(avisos.notifyUser).not.toHaveBeenCalled();
  });
});
