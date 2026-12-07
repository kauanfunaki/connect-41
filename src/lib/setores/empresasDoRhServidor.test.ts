import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// A leitura da regra do RH (06/12/2026, MEL-1142) com o banco simulado: as
// telas do DP 2 com o Recrutamento no "Também em", o DP com "Clientes" e o
// Recrutamento com "Só as do escritório". Perfis de um e de dois setores.
//
// Desde 07/12/2026 (MIG-1173, etapa 1 do DP único) o dono das telas é o DP; o
// DP 2 continua no banco até a etapa 5, e quem é dele é também do DP (o
// contexto de autenticação acrescenta, ver `setorIncorporado.ts`).

const m = vi.hoisted(() => ({
  db: { sector: { findMany: vi.fn() }, company: { findMany: vi.fn() } },
  estados: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/modules", () => ({ getTenantModuleStates: m.estados }));

const { filtrarEmpresasDoRh, lerAlcanceNoRh, recusaDoRh } = await import("./empresasDoRhServidor");

const ctx = (role: UserRole, sectors: string[]) => ({ tenantId: "escritorio-a", role, sectors });
const EMPRESAS = [{ id: "emp-cliente" }, { id: "emp-escritorio" }];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.db.sector.findMany.mockResolvedValue([
    { code: "dp", hrCompanies: "CLIENTES" },
    { code: "dp2", hrCompanies: "CLIENTES" },
    { code: "recrutamento", hrCompanies: "ESCRITORIO" },
    { code: "bpo", hrCompanies: null },
  ]);
  m.db.company.findMany.mockResolvedValue([{ id: "emp-escritorio" }]);
  m.estados.mockResolvedValue([
    { code: "dp2_competencia", sectorCodes: ["dp", "recrutamento"] },
    { code: "dp2_ferias", sectorCodes: ["dp", "recrutamento"] },
    { code: "bpo_pagar", sectorCodes: ["bpo"] },
  ]);
});

describe("empresas do RH no servidor", () => {
  it("Recrutamento: o seletor do DP 2 só oferece a empresa do escritório, e a ação na cliente é recusada", async () => {
    const quem = ctx("SECTOR_USER", ["recrutamento"]);
    expect((await filtrarEmpresasDoRh(quem, EMPRESAS)).map((e) => e.id)).toEqual(["emp-escritorio"]);
    expect(await recusaDoRh(quem, ["emp-cliente"])).toMatch(/fora das empresas que o seu setor vê no RH/);
    expect(await recusaDoRh(quem, ["emp-escritorio"])).toBeNull();
  });

  it("DP: as clientes, sem a do escritório", async () => {
    const quem = ctx("SECTOR_USER", ["dp"]);
    expect((await filtrarEmpresasDoRh(quem, EMPRESAS)).map((e) => e.id)).toEqual(["emp-cliente"]);
    expect(await recusaDoRh(quem, ["emp-escritorio"])).not.toBeNull();
  });

  it("DP e Recrutamento juntos: todas", async () => {
    expect(await filtrarEmpresasDoRh(ctx("SECTOR_USER", ["dp", "recrutamento"]), EMPRESAS)).toEqual(EMPRESAS);
  });

  it("quem era só do DP 2 (com o DP acrescentado) segue com a regra do DP 2", async () => {
    const quem = ctx("SECTOR_USER", ["dp2", "dp"]);
    expect((await filtrarEmpresasDoRh(quem, EMPRESAS)).map((e) => e.id)).toEqual(["emp-cliente"]);
  });

  it("a regra do DP mais estreita que a do DP 2 não tira empresa de quem era do DP 2", async () => {
    m.db.sector.findMany.mockResolvedValue([
      { code: "dp", hrCompanies: "ESCRITORIO" },
      { code: "dp2", hrCompanies: "CLIENTES" },
    ]);
    expect(await filtrarEmpresasDoRh(ctx("SECTOR_USER", ["dp2", "dp"]), EMPRESAS)).toEqual(EMPRESAS);
    // Quem é só do DP fica com a regra do DP: não ganha a do DP 2.
    expect((await filtrarEmpresasDoRh(ctx("SECTOR_USER", ["dp"]), EMPRESAS)).map((e) => e.id)).toEqual(["emp-escritorio"]);
  });

  it("administrador vê todas sem ler regra nenhuma", async () => {
    expect(await lerAlcanceNoRh(ctx("ADMIN", []))).toEqual({ clientes: true, escritorio: true });
    expect(m.db.sector.findMany).not.toHaveBeenCalled();
  });

  it("setor sem regra não lê os módulos nem as empresas", async () => {
    expect(await filtrarEmpresasDoRh(ctx("SECTOR_USER", ["bpo"]), EMPRESAS)).toEqual(EMPRESAS);
    expect(m.estados).not.toHaveBeenCalled();
    expect(m.db.company.findMany).not.toHaveBeenCalled();
  });

  it("antes da migration (coluna que não existe), vale todas e a tela não cai", async () => {
    m.db.sector.findMany.mockRejectedValue(new Error("Unknown column 'hrCompanies'"));
    expect(await filtrarEmpresasDoRh(ctx("SECTOR_USER", ["recrutamento"]), EMPRESAS)).toEqual(EMPRESAS);
    expect(await recusaDoRh(ctx("SECTOR_USER", ["recrutamento"]), ["emp-cliente"])).toBeNull();
  });
});
