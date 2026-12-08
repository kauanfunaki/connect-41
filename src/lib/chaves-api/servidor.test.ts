import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// A chave do escritório com um banco de mentira (07/12/2026, FUN-1161): o que
// importa é a régua — revogada, vencida, sem escopo, fora da lista de IPs,
// módulo desligado — e que só o hash vai ao banco, nunca a chave.

const m = vi.hoisted(() => ({
  findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), count: vi.fn(), create: vi.fn(),
  usuarios: vi.fn(), acharUsuario: vi.fn(), criarUsuario: vi.fn(), moduloLigado: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/prisma", () => {
  const apiKey = { findUnique: m.findUnique, findFirst: m.findFirst, findMany: m.findMany, updateMany: m.updateMany, count: m.count, create: m.create };
  const user = { findMany: m.usuarios, findFirst: m.acharUsuario, create: m.criarUsuario };
  return { getPrisma: () => ({ apiKey, user, $transaction: (fn: (tx: unknown) => unknown) => fn({ apiKey }) }) };
});
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado }));
vi.mock("@/lib/audit", () => ({ logAudit: m.audit }));

import { autenticarChave, criarChave, hashDaChave, revogarChave, trocarChave } from "./servidor";
import { ErroApi } from "@/lib/api-v1/erros";

const CHAVE = `c41k_${"cd".repeat(32)}`;
const AGORA = Date.now();
const pedido = (authorization?: string) => new Request("http://localhost/api/v1/empresas", { headers: authorization ? { authorization } : {} });
function registro(sobre: Record<string, unknown> = {}) {
  return {
    id: "chave-1", tenantId: "esc-a", name: "Power BI", hint: "c41k_cdcd…cdcd", keyHash: hashDaChave(CHAVE), scopes: "empresas:ler,documentos-fiscais:ler",
    environment: "producao", expiresAt: null, revokedAt: null, allowedIps: null, lastUsedAt: null, createdAt: new Date(AGORA - 864e5),
    tenant: { active: true, subscription: { status: "ACTIVE" } },
    ...sobre,
  };
}
async function codigo(p: Promise<unknown>) {
  try { await p; return "ok"; } catch (e) { return e instanceof ErroApi ? `${e.status} ${e.code}` : String(e); }
}
const ADMIN: AuthContext = { userId: "adm-a", tenantId: "esc-a", homeTenantId: "esc-a", role: "ADMIN", sectors: [], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null };

beforeEach(() => {
  vi.clearAllMocks();
  m.moduloLigado.mockResolvedValue(true);
  m.updateMany.mockResolvedValue({ count: 1 });
  m.findUnique.mockResolvedValue(registro());
  m.count.mockResolvedValue(0);
  m.usuarios.mockResolvedValue([]);
});

describe("autenticar pela chave do escritório", () => {
  it("procura pelo hash, nunca pela chave, e devolve o escritório com os escopos da chave", async () => {
    const identificada = vi.fn();
    const ator = await autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", "200.10.0.1", identificada);
    expect(m.findUnique.mock.calls[0][0].where).toEqual({ keyHash: hashDaChave(CHAVE) });
    expect(JSON.stringify(m.findUnique.mock.calls)).not.toContain(CHAVE);
    expect(ator).toMatchObject({ tipo: "chave", tenantId: "esc-a", escopos: ["empresas:ler", "documentos-fiscais:ler"], chave: { id: "chave-1", nome: "Power BI", ambiente: "producao" } });
    expect(identificada).toHaveBeenCalledWith({ tenantId: "esc-a", id: "chave-1", nome: "Power BI" });
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: "chave-1" }, data: { lastUsedAt: expect.any(Date), lastUsedIp: "200.10.0.1" } });
  });

  it("sem chave, fora do formato ou desconhecida: 401 invalid_token", async () => {
    expect(await codigo(autenticarChave(pedido(), "empresas:ler", null))).toBe("401 invalid_token");
    expect(await codigo(autenticarChave(pedido(`Bearer c41k_curta`), "empresas:ler", null))).toBe("401 invalid_token");
    expect(m.findUnique).not.toHaveBeenCalled();
    m.findUnique.mockResolvedValue(null);
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("401 invalid_token");
  });

  it("chave revogada: 401 revoked_token, mesmo sem validade", async () => {
    m.findUnique.mockResolvedValue(registro({ revokedAt: new Date(AGORA - 1000) }));
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("401 revoked_token");
  });

  it("chave vencida (o fim da sobreposição da troca): 401 expired_token", async () => {
    m.findUnique.mockResolvedValue(registro({ expiresAt: new Date(AGORA - 1000) }));
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("401 expired_token");
  });

  it("sem o escopo da rota: 403 insufficient_scope", async () => {
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "chamados:ler", null))).toBe("403 insufficient_scope");
  });

  it("fora da lista de IPs: 403 ip_not_allowed", async () => {
    m.findUnique.mockResolvedValue(registro({ allowedIps: "200.10.0.0/24" }));
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", "200.10.0.9"))).toBe("ok");
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", "8.8.8.8"))).toBe("403 ip_not_allowed");
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("403 ip_not_allowed");
  });

  it("API desligada, ou o módulo do escopo desligado: 403 module_disabled", async () => {
    m.moduloLigado.mockImplementation(async (_t: string, code: string) => code !== "api_leitura");
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("403 module_disabled");
    m.moduloLigado.mockImplementation(async (_t: string, code: string) => code !== "fiscal_documentos");
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "documentos-fiscais:ler", null))).toBe("403 module_disabled");
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("ok");
  });

  it("escritório inativo ou com a assinatura somente leitura: 403 office_unavailable", async () => {
    m.findUnique.mockResolvedValue(registro({ tenant: { active: false, subscription: null } }));
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), "empresas:ler", null))).toBe("403 office_unavailable");
  });

  it("sem escopo pedido (a /eu): qualquer chave válida", async () => {
    m.findUnique.mockResolvedValue(registro({ scopes: "arquivos:ler" }));
    expect(await codigo(autenticarChave(pedido(`Bearer ${CHAVE}`), null, null))).toBe("ok");
  });
});

describe("criar, trocar e revogar", () => {
  it("só o administrador cuida das chaves", async () => {
    const pessoa: AuthContext = { ...ADMIN, role: "SECTOR_USER" };
    expect(await codigo(criarChave(pessoa, { name: "x", scopes: ["empresas:ler"], days: 365 }))).toBe("403 forbidden");
    expect(await codigo(revogarChave(pessoa, "chave-1"))).toBe("403 forbidden");
  });

  it("grava só o hash e a pista, devolve a chave uma vez, e a Auditoria não leva a chave", async () => {
    m.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "chave-nova", ...data, lastUsedAt: null, lastUsedIp: null, createdAt: new Date(), revokedAt: null, previousKeyId: null,
    }));
    const { chave, registro: r } = await criarChave(ADMIN, { name: "Fluxo do n8n", scopes: ["chamados:ler"], environment: "teste", days: 0, ips: "" });
    expect(chave).toMatch(/^c41t_[a-f0-9]{64}$/);
    const data = m.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ tenantId: "esc-a", keyHash: hashDaChave(chave), scopes: "chamados:ler", environment: "teste", expiresAt: null, allowedIps: null, createdById: "adm-a" });
    expect(JSON.stringify(data)).not.toContain(chave);
    expect(r).toMatchObject({ hint: `${chave.slice(0, 9)}…${chave.slice(-4)}`, situacao: "ativa" });
    expect(JSON.stringify(r)).not.toContain(chave);
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(chave);
    expect(m.audit.mock.calls[0][0]).toMatchObject({ action: "chave_api.create", entityType: "ApiKey", metadata: { nome: "Fluxo do n8n" } });
  });

  it("a primeira chave com escrita cria o usuário técnico \"Integração\" do escritório, uma vez só; a de leitura, não", async () => {
    m.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: `chave-${m.create.mock.calls.length}`, ...data, lastUsedAt: null, lastUsedIp: null, createdAt: new Date(), revokedAt: null, previousKeyId: null,
    }));
    // O banco de mentira guarda o técnico criado, por escritório.
    const tecnicos = new Map<string, { id: string }>();
    m.acharUsuario.mockImplementation(async ({ where }: { where: { tenantId: string; technical: boolean } }) => (where.technical ? (tecnicos.get(where.tenantId) ?? null) : null));
    m.criarUsuario.mockImplementation(async ({ data }: { data: { tenantId: string } }) => {
      const t = { id: `integ-${data.tenantId}` };
      tecnicos.set(data.tenantId, t);
      return t;
    });

    await criarChave(ADMIN, { name: "Leitura do BI", scopes: ["empresas:ler"], days: 0 });
    expect(m.criarUsuario).not.toHaveBeenCalled();
    await criarChave(ADMIN, { name: "ERP", scopes: ["chamados:ler", "chamados:escrever"], days: 0 });
    await criarChave(ADMIN, { name: "n8n", scopes: ["tarefas:escrever"], days: 0 });
    expect(m.criarUsuario).toHaveBeenCalledTimes(1);
    expect(m.criarUsuario.mock.calls[0][0].data).toMatchObject({
      tenantId: "esc-a", name: "Integração", email: "integracao@integracao.invalid", technical: true, active: false, role: "SECTOR_ADMIN",
    });
    // Sem senha: o hash não é bcrypt, e nenhuma senha confere.
    expect(m.criarUsuario.mock.calls[0][0].data.passwordHash).not.toMatch(/^\$2[aby]\$/);

    // Outro escritório ganha o técnico dele.
    await criarChave({ ...ADMIN, userId: "adm-b", tenantId: "esc-b", homeTenantId: "esc-b" }, { name: "ERP", scopes: ["arquivos:escrever"], days: 0 });
    expect(m.criarUsuario).toHaveBeenCalledTimes(2);
    expect(m.criarUsuario.mock.calls[1][0].data).toMatchObject({ tenantId: "esc-b", technical: true });
  });

  it("não cria com a API desligada", async () => {
    m.moduloLigado.mockResolvedValue(false);
    expect(await codigo(criarChave(ADMIN, { name: "x", scopes: ["empresas:ler"], days: 365 }))).toBe("403 forbidden");
  });

  it("a troca faz a chave nova com a mesma configuração, e a antiga vale até o fim da sobreposição", async () => {
    const criada = new Date(AGORA - 10 * 864e5);
    m.findFirst.mockResolvedValue({ ...registro({ createdAt: criada, expiresAt: new Date(criada.getTime() + 365 * 864e5), allowedIps: "200.10.0.1" }), createdById: null, previousKeyId: null, lastUsedIp: null });
    m.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "chave-2", ...data, lastUsedAt: null, lastUsedIp: null, createdAt: new Date(), revokedAt: null }));
    const { chave } = await trocarChave(ADMIN, "chave-1", { days: 7 });
    expect(m.findFirst.mock.calls[0][0].where).toEqual({ id: "chave-1", tenantId: "esc-a" });
    const fim = m.updateMany.mock.calls[0][0].data.expiresAt as Date;
    expect(Math.round((fim.getTime() - AGORA) / 864e5)).toBe(7);
    expect(m.create.mock.calls[0][0].data).toMatchObject({ name: "Power BI", scopes: "empresas:ler,documentos-fiscais:ler", allowedIps: "200.10.0.1", previousKeyId: "chave-1", keyHash: hashDaChave(chave) });
    expect(m.audit.mock.calls[0][0].action).toBe("chave_api.rotate");
  });

  it("a chave de outro escritório não é achada para trocar nem revogar", async () => {
    m.findFirst.mockResolvedValue(null);
    expect(await codigo(trocarChave(ADMIN, "chave-do-b", { days: 7 }))).toBe("404 not_found");
    expect(await codigo(revogarChave(ADMIN, "chave-do-b"))).toBe("404 not_found");
    expect(m.updateMany).not.toHaveBeenCalled();
  });

  it("revogar marca a data e quem revogou", async () => {
    m.findFirst.mockResolvedValue({ ...registro(), createdById: null, previousKeyId: null, lastUsedIp: null });
    await revogarChave(ADMIN, "chave-1");
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: "chave-1", tenantId: "esc-a", revokedAt: null }, data: { revokedAt: expect.any(Date), revokedById: "adm-a" } });
    expect(m.audit.mock.calls[0][0].action).toBe("chave_api.revoke");
  });
});
