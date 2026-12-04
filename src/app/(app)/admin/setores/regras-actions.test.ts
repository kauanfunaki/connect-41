import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// As regras do setor (04/12/2026, MEL-1063): só Administrador e Super Admin
// mudam; a tela no lugar tem de ser ligada e do próprio setor; a chave do foco
// só vale nos setores cujas telas seguem a empresa.

const m = vi.hoisted(() => ({
  db: { sector: { findFirst: vi.fn(), update: vi.fn() } },
  ctx: { tenantId: "escritorio-a", userId: "admin-1", role: "ADMIN" as UserRole, sectors: [] as string[], subscriptionReadOnly: false },
  estados: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/modules", () => ({ getTenantModuleStates: m.estados }));
vi.mock("@/lib/empresas/foco", () => ({ setoresDoFoco: () => new Set(["bpo"]) }));

const { alternarEmpresaPorVez, definirTrocaDoSetor, voltarTrocasAoPadrao } = await import("./regras-actions");

const REC = { id: "setor-rec", code: "recrutamento", label: "Recrutamento", screenSwaps: null };
const BPO = { id: "setor-bpo", code: "bpo", label: "BPO", screenSwaps: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.ctx.role = "ADMIN";
  m.db.sector.findFirst.mockResolvedValue(REC);
  m.db.sector.update.mockResolvedValue({});
  m.estados.mockResolvedValue([
    { code: "recrutamento_whatsapp", label: "WhatsApp", enabled: true, sectorCodes: ["recrutamento"] },
    { code: "recrutamento_vagas", label: "Vagas", enabled: true, sectorCodes: ["recrutamento"] },
    { code: "recrutamento_testes", label: "Testes", enabled: false, sectorCodes: ["recrutamento"] },
    { code: "atendimento", label: "Atendimento", enabled: true, sectorCodes: ["controladoria", "recrutamento"] },
  ]);
});

describe("definirTrocaDoSetor", () => {
  it("tirar a troca padrão do Recrutamento grava null e atualiza o menu", async () => {
    expect(await definirTrocaDoSetor("setor-rec", "atendimento", null)).toBeNull();
    expect(m.db.sector.update).toHaveBeenCalledWith({ where: { id: "setor-rec" }, data: { screenSwaps: '{"atendimento":null}' } });
    expect(m.logAudit.mock.calls[0]![0]).toMatchObject({ action: "sector.update", metadata: { setor: "Recrutamento", regra: "Atendimento abre a tela de sempre" } });
    expect(m.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("escolher o padrão de novo apaga a escolha", async () => {
    m.db.sector.findFirst.mockResolvedValue({ ...REC, screenSwaps: '{"atendimento":null}' });
    expect(await definirTrocaDoSetor("setor-rec", "atendimento", "recrutamento_whatsapp")).toBeNull();
    expect(m.db.sector.update).toHaveBeenCalledWith({ where: { id: "setor-rec" }, data: { screenSwaps: null } });
  });

  it("recusa tela desligada, tela do Geral e tela de fora do setor", async () => {
    for (const modulo of ["recrutamento_testes", "atendimento", "tech_controle_interno"]) {
      expect(await definirTrocaDoSetor("setor-rec", "espacos", modulo), modulo).toEqual({ error: "Escolha uma tela ligada deste setor." });
    }
    expect(m.db.sector.update).not.toHaveBeenCalled();
  });

  it("recusa tela do Geral que não troca e quem não administra", async () => {
    expect(await definirTrocaDoSetor("setor-rec", "agenda", "recrutamento_vagas")).toEqual({ error: "Essa tela do Geral não troca." });
    m.ctx.role = "SECTOR_ADMIN";
    expect(await definirTrocaDoSetor("setor-rec", "espacos", "recrutamento_vagas")).toEqual({ error: expect.stringContaining("Administrador") });
    expect(m.db.sector.update).not.toHaveBeenCalled();
  });
});

describe("voltarTrocasAoPadrao", () => {
  it("apaga a escolha do setor", async () => {
    expect(await voltarTrocasAoPadrao("setor-rec")).toBeNull();
    expect(m.db.sector.update).toHaveBeenCalledWith({ where: { id: "setor-rec" }, data: { screenSwaps: null } });
  });
});

describe("alternarEmpresaPorVez", () => {
  it("liga e desliga onde as telas seguem a empresa", async () => {
    m.db.sector.findFirst.mockResolvedValue(BPO);
    expect(await alternarEmpresaPorVez("setor-bpo", false)).toBeNull();
    expect(m.db.sector.update).toHaveBeenCalledWith({ where: { id: "setor-bpo" }, data: { companyFocus: false } });
  });

  it("recusa nos outros setores", async () => {
    expect(await alternarEmpresaPorVez("setor-rec", true)).toEqual({ error: "As telas deste setor não mostram uma empresa por vez." });
    expect(m.db.sector.update).not.toHaveBeenCalled();
  });
});
