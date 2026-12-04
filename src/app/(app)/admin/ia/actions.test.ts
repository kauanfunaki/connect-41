import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// O interruptor do cartão do agente em /admin/ia (04/12/2026, MEL-1064): liga
// e desliga sem abrir o painel, com a mesma permissão e a mesma auditoria do
// "Salvar" do painel — e grava só o ligado.

const m = vi.hoisted(() => ({
  db: { tenantAgent: { upsert: vi.fn() } },
  ctx: { tenantId: "escritorio-a" as string | null, userId: "admin-1", role: "ADMIN" as UserRole, subscriptionReadOnly: false },
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));

const { definirAgenteLigado } = await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.ctx = { tenantId: "escritorio-a", userId: "admin-1", role: "ADMIN", subscriptionReadOnly: false };
  m.db.tenantAgent.upsert.mockResolvedValue({});
});

describe("quem pode ligar e desligar", () => {
  it.each(["ADMIN", "SUPER_ADMIN"] as UserRole[])("%s liga e desliga", async (role) => {
    m.ctx.role = role;
    expect(await definirAgenteLigado("assistente_do_fiscal", true)).toEqual({ success: true });
    expect(await definirAgenteLigado("assistente_do_fiscal", false)).toEqual({ success: true });
  });

  it.each(["SECTOR_ADMIN", "SECTOR_USER", "READONLY"] as UserRole[])("%s não: nada grava nem audita", async (role) => {
    m.ctx.role = role;
    expect(await definirAgenteLigado("assistente_do_fiscal", true)).toEqual({ error: "Sem permissão para configurar agentes de IA." });
    expect(m.db.tenantAgent.upsert).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("sem escritório na sessão: recusa", async () => {
    m.ctx.tenantId = null;
    expect(await definirAgenteLigado("assistente_do_fiscal", true)).toEqual({ error: "Não autenticado" });
    expect(m.db.tenantAgent.upsert).not.toHaveBeenCalled();
  });
});

describe("o que grava", () => {
  it("só o ligado, no escritório de quem pede — o modelo e os tetos gravados ficam", async () => {
    await definirAgenteLigado("assistente_do_bpo", false);
    expect(m.db.tenantAgent.upsert).toHaveBeenCalledWith({
      where: { tenantId_agentCode: { tenantId: "escritorio-a", agentCode: "assistente_do_bpo" } },
      create: { tenantId: "escritorio-a", agentCode: "assistente_do_bpo", enabled: false },
      update: { enabled: false },
    });
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/ia");
  });

  it("audita como o Salvar do painel", async () => {
    await definirAgenteLigado("assistente_do_bpo", true);
    expect(m.logAudit).toHaveBeenCalledWith({
      tenantId: "escritorio-a",
      userId: "admin-1",
      action: "tenant.agent.update",
      entityType: "TenantAgent",
      entityId: "assistente_do_bpo",
      metadata: { enabled: true },
    });
  });

  it("agente fora do catálogo ou valor que não é sim/não: recusa sem gravar", async () => {
    expect(await definirAgenteLigado("agente_inventado", true)).toEqual({ error: "Agente desconhecido." });
    expect(await definirAgenteLigado("assistente_do_bpo", "true" as unknown as boolean)).toEqual({ error: "Valor inválido." });
    expect(m.db.tenantAgent.upsert).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("erro no banco: devolve o erro e não audita", async () => {
    m.db.tenantAgent.upsert.mockRejectedValue(new Error("caiu"));
    expect(await definirAgenteLigado("assistente_do_bpo", true)).toEqual({ error: "Erro ao ligar o agente." });
    expect(m.logAudit).not.toHaveBeenCalled();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
