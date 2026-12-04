import { beforeEach, describe, expect, it, vi } from "vitest";

// A nota dos atendimentos passou a depender só do Atendimento ligado
// (04/12/2026, MEL-1060): a tela Conversas saiu do menu e a avaliação não pode
// parar em silêncio por causa do módulo dela.

const m = vi.hoisted(() => ({
  configDoAtendimento: vi.fn(),
  isModuleEnabled: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("./contexto", () => ({ configDoAtendimento: m.configDoAtendimento }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.isModuleEnabled }));
vi.mock("@/lib/ai", () => ({ evaluateConversationWriting: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ atendimentoCiclo: { findFirst: m.findFirst } }),
}));

const { avaliarAoEncerrar } = await import("./avaliacaoServidor");

describe("avaliarAoEncerrar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Ciclo que não está encerrado: avaliarCiclo lê e para, sem chamar a IA.
    m.findFirst.mockResolvedValue(null);
    m.isModuleEnabled.mockResolvedValue(false);
  });

  it("avalia com o Atendimento ligado, sem olhar o módulo da antiga tela Conversas", async () => {
    m.configDoAtendimento.mockResolvedValue({ enabled: true, triagem: "controladoria" });
    await avaliarAoEncerrar("t1", "c1");
    expect(m.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1", tenantId: "t1" } }));
    expect(m.isModuleEnabled).not.toHaveBeenCalled();
  });

  it("não avalia com o Atendimento desligado", async () => {
    m.configDoAtendimento.mockResolvedValue({ enabled: false, triagem: "" });
    await avaliarAoEncerrar("t1", "c1");
    expect(m.findFirst).not.toHaveBeenCalled();
  });

  it("nunca lança: a falha fica no log", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    m.configDoAtendimento.mockRejectedValue(new Error("banco fora"));
    await expect(avaliarAoEncerrar("t1", "c1")).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
