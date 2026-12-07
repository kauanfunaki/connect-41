import { beforeEach, describe, expect, it, vi } from "vitest";

// A vitrine das integrações não grava a conta do Omie de uma empresa (TES-1117,
// 07/12/2026). A chave "empresa:<id>" (e a "financeiro:<id>") vinha do navegador
// sem conferência: o escritório A gravava uma conta ligada à empresa do B, e a
// leitura agendada das contas gravava no A as contas com a empresa do B. A conta
// de cada empresa nasce só pela seção do Omie, que confere a empresa.

const m = vi.hoisted(() => ({
  ctx: { tenantId: "t-a", userId: "u-a", role: "ADMIN", sectors: [] as string[], subscriptionReadOnly: false },
  salvas: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/auth/context", async () => {
  const papeis = await vi.importActual<typeof import("@/lib/auth/papeis")>("@/lib/auth/papeis");
  return { ...papeis, getAuthContext: async () => m.ctx };
});
vi.mock("@/lib/integracoes/data", () => ({
  lerConfig: () => ({}),
  salvarIntegracao: async (p: Record<string, unknown>) => {
    m.salvas.push(p);
    return { ok: true, id: "integracao-nova" };
  },
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/audit", () => ({ logAudit: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { salvarConexao } from "./conexao-actions";

function formulario(instanceKey: string) {
  const f = new FormData();
  f.set("code", "omie");
  f.set("instanceKey", instanceKey);
  f.set("appKey", "chave-de-teste");
  f.set("appSecret", "valor-de-teste");
  return f;
}

beforeEach(() => {
  m.salvas = [];
});

describe("salvarConexao: a chave de empresa fica com a seção do Omie", () => {
  it.each(["empresa:empresa-do-outro-escritorio", "financeiro:empresa-do-outro-escritorio"])("recusa %s sem gravar", async (chave) => {
    const r = await salvarConexao(null, formulario(chave));
    expect(r).toEqual({ error: expect.stringMatching(/seção do Omie/) });
    expect(m.salvas).toEqual([]);
  });

  it("a conexão de sempre (instância padrão) continua gravando", async () => {
    const r = await salvarConexao(null, formulario("default"));
    expect(r).toEqual({ success: true });
    expect(m.salvas).toHaveLength(1);
    expect(m.salvas[0]).toMatchObject({ tenantId: "t-a", code: "omie", instanceKey: "default" });
  });
});
