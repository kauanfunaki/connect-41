import { beforeEach, describe, expect, it, vi } from "vitest";

// O que se testa: toda linha nova da auditoria leva o nome de quem agiu
// (`actorName`) — é o que a trilha mostra depois que o usuário é excluído — e,
// desde 05/12/2026 (FUN-1111), o IP, o navegador e o resultado.

const user = { findUnique: vi.fn() };
const auditLog = { create: vi.fn() };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ user, auditLog }) }));

const cabecalhos = vi.fn();
vi.mock("next/headers", () => ({ headers: () => cabecalhos() }));

const { logAudit } = await import("./audit");

const SEM_ORIGEM = { ip: null, userAgent: null, ok: null };

beforeEach(() => {
  vi.clearAllMocks();
  // Fora de requisição, o `headers()` do Next lança.
  cabecalhos.mockImplementation(() => {
    throw new Error("`headers` was called outside a request scope.");
  });
});

describe("logAudit", () => {
  it("grava o nome de quem agiu junto do id", async () => {
    user.findUnique.mockResolvedValue({ name: "Ana Souza" });
    await logAudit({ tenantId: "t1", userId: "u1", action: "company.update", entityType: "Company", entityId: "e1" });
    // `technical` desde 08/12/2026 (FUN-1217): a Integração aparece como "Integração (chave …)".
    expect(user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" }, select: { name: true, technical: true } });
    expect(auditLog.create).toHaveBeenCalledWith({
      data: { tenantId: "t1", userId: "u1", actorName: "Ana Souza", action: "company.update", entityType: "Company", entityId: "e1", metadata: undefined, ...SEM_ORIGEM },
    });
  });

  it("rotina do sistema grava o nome dela, sem usuário (05/11/2026)", async () => {
    await logAudit({ tenantId: "t1", rotina: "roboDoSocietario", action: "company.ie_situacao", entityType: "Company", entityId: "e1" });
    expect(user.findUnique).not.toHaveBeenCalled();
    expect(auditLog.create).toHaveBeenCalledWith({
      data: { tenantId: "t1", userId: null, actorName: "Robô do Societário", action: "company.ie_situacao", entityType: "Company", entityId: "e1", metadata: undefined, ...SEM_ORIGEM },
    });
  });

  it("cliente do portal grava o nome com a marca do portal, sem usuário", async () => {
    await logAudit({ tenantId: "t1", clienteDoPortal: { nome: "Maria Cliente" }, action: "auth.portal.login", ok: true });
    expect(user.findUnique).not.toHaveBeenCalled();
    expect(auditLog.create.mock.calls[0]![0].data).toMatchObject({ userId: null, actorName: "Maria Cliente (portal)", ok: true });
  });

  it("dentro de uma requisição, grava o IP e o navegador sem que quem chama passe", async () => {
    user.findUnique.mockResolvedValue({ name: "Ana Souza" });
    cabecalhos.mockResolvedValue(new Headers({ "x-forwarded-for": "177.92.14.20, 10.0.0.1", "user-agent": "Mozilla/5.0 Chrome/131" }));
    await logAudit({ tenantId: "t1", userId: "u1", action: "auth.login", ok: true });
    expect(auditLog.create.mock.calls[0]![0].data).toMatchObject({ ip: "177.92.14.20", userAgent: "Mozilla/5.0 Chrome/131", ok: true, metadata: undefined });
  });

  it("ação que veio por token ganha viaToken nos detalhes", async () => {
    user.findUnique.mockResolvedValue({ name: "Ana Souza" });
    cabecalhos.mockResolvedValue(new Headers({ authorization: "Bearer c41_abc" }));
    await logAudit({ tenantId: "t1", userId: "u1", action: "tech_interno.item.create", metadata: { title: "Item" } });
    expect(auditLog.create.mock.calls[0]![0].data.metadata).toEqual({ title: "Item", viaToken: true });
  });

  it("a origem passada vence a da requisição", async () => {
    user.findUnique.mockResolvedValue({ name: "Ana Souza" });
    cabecalhos.mockResolvedValue(new Headers({ "x-forwarded-for": "1.1.1.1" }));
    await logAudit({ tenantId: "t1", userId: "u1", action: "auth.logout", origem: { ip: "2.2.2.2", userAgent: null, viaToken: false } });
    expect(auditLog.create.mock.calls[0]![0].data).toMatchObject({ ip: "2.2.2.2", userAgent: null });
  });

  it("falha ao gravar não derruba a ação (best-effort)", async () => {
    user.findUnique.mockResolvedValue(null);
    auditLog.create.mockRejectedValue(new Error("coluna actorName não existe"));
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(logAudit({ tenantId: "t1", userId: "u1", action: "x" })).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
