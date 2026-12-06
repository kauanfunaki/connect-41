import { beforeEach, describe, expect, it, vi } from "vitest";

// O registro da entrada na Auditoria (05/12/2026, FUN-1111).

const m = vi.hoisted(() => ({ logAudit: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ portalUser: { findUnique: m.findUnique } }) }));

const { depoisDaResposta, ehPrimeiraRecusa, registrarFalhaDeEntrada, registrarNoPortal } = await import("./registroDeAcesso");
const { hit } = await import("@/lib/rateLimit");

beforeEach(() => vi.clearAllMocks());

describe("registrarFalhaDeEntrada", () => {
  it("uma linha recusada em cada conta do e-mail, no escritório dela", async () => {
    await registrarFalhaDeEntrada({
      action: "auth.login_falhou",
      contas: [
        { id: "u1", tenantId: "t1" },
        { id: "u2", tenantId: "t2" },
      ],
      metadata: { motivo: "senha incorreta", via: "formulário" },
    });
    expect(m.logAudit).toHaveBeenCalledTimes(2);
    expect(m.logAudit).toHaveBeenNthCalledWith(2, {
      action: "auth.login_falhou",
      metadata: { motivo: "senha incorreta", via: "formulário" },
      tenantId: "t2",
      userId: "u2",
      ok: false,
    });
  });

  it("e-mail sem conta não grava nada", async () => {
    await registrarFalhaDeEntrada({ action: "auth.login_falhou", contas: [], metadata: { motivo: "senha incorreta" } });
    expect(m.logAudit).not.toHaveBeenCalled();
  });
});

describe("ehPrimeiraRecusa", () => {
  it("só a primeira recusa da janela vira linha de bloqueio", () => {
    const chave = "teste-recusa:primeira-da-janela";
    const resultados = Array.from({ length: 8 }, () => hit(chave, 5));
    expect(resultados.map((r) => ehPrimeiraRecusa(r, 5))).toEqual([false, false, false, false, false, true, false, false]);
  });
});

describe("registrarNoPortal", () => {
  it("grava com o nome e o escritório da conta do portal", async () => {
    m.findUnique.mockResolvedValue({ name: "Maria Cliente", tenantId: "t9" });
    await registrarNoPortal({ action: "auth.portal.login", portalUserId: "p1", ok: true, metadata: { via: "Google" } });
    expect(m.logAudit).toHaveBeenCalledWith({
      action: "auth.portal.login",
      ok: true,
      metadata: { via: "Google" },
      tenantId: "t9",
      clienteDoPortal: { nome: "Maria Cliente" },
      entityType: "PortalUser",
      entityId: "p1",
    });
  });

  it("conta que não existe mais, ou banco fora, não grava e não lança", async () => {
    m.findUnique.mockResolvedValueOnce(null);
    await registrarNoPortal({ action: "auth.portal.logout", portalUserId: "p1" });
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    m.findUnique.mockRejectedValueOnce(new Error("banco fora"));
    await expect(registrarNoPortal({ action: "auth.portal.logout", portalUserId: "p1" })).resolves.toBeUndefined();
    erro.mockRestore();
    expect(m.logAudit).not.toHaveBeenCalled();
  });
});

describe("depoisDaResposta", () => {
  it("fora de requisição, roda na hora", async () => {
    const tarefa = vi.fn(async () => undefined);
    depoisDaResposta(tarefa);
    expect(tarefa).toHaveBeenCalled();
  });
});
