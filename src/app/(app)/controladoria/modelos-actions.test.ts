import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// Quem administra os modelos de transferência (17/12/2026, FUN-1439): a
// Controladoria e o administrador. Perfis de um setor só, como no escritório.

const m = vi.hoisted(() => ({
  ctx: { tenantId: "t1", userId: "u1", role: "SECTOR_ADMIN" as UserRole, sectors: ["controladoria"], subscriptionReadOnly: false },
  linhas: [] as Record<string, unknown>[],
  upsert: vi.fn(),
  logAudit: vi.fn(),
  setoresDaTela: ["controladoria"],
  ligado: true,
}));

vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/modules", () => ({
  isModuleEnabled: async () => m.ligado,
  setorDoModulo: async () => m.setoresDaTela[0],
  setoresDoModulo: async () => m.setoresDaTela,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ handoffTemplate: { findMany: async () => m.linhas, upsert: m.upsert } }) }));
vi.mock("@/lib/sectors", () => ({ getSectorMaps: async () => ({ options: [{ value: "fiscal", label: "Fiscal", color: "#000" }], labels: {}, colors: {} }) }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { salvarModelo, excluirModelo, restaurarModelo } = await import("./modelos-actions");

const dados = { label: "Troca de contador", campos: [], setores: [{ setor: "fiscal", tarefas: ["Conferir"] }], exigeContrato: true, prazo: null, dicaDaDescricao: "", notaDoCadastro: "" };
const como = (role: UserRole, sectors: string[], subscriptionReadOnly = false) => Object.assign(m.ctx, { role, sectors, subscriptionReadOnly });

beforeEach(() => {
  vi.clearAllMocks();
  m.linhas = [];
  m.setoresDaTela = ["controladoria"];
  m.ligado = true;
  como("SECTOR_ADMIN", ["controladoria"]);
});

describe("quem pode", () => {
  it.each<[string, UserRole, string[], boolean]>([
    ["a coordenação da Controladoria", "SECTOR_ADMIN", ["controladoria"], true],
    ["quem trabalha na Controladoria", "SECTOR_USER", ["controladoria"], true],
    ["o administrador, sem setor", "ADMIN", [], true],
    ["a coordenação do Fiscal", "SECTOR_ADMIN", ["fiscal"], false],
    ["quem trabalha no Societário", "SECTOR_USER", ["societario"], false],
    ["a Diretoria", "READONLY", ["controladoria"], false],
  ])("%s", async (_, role, sectors, pode) => {
    como(role, sectors);
    for (const r of [await salvarModelo(null, dados), await excluirModelo("BAIXA_CNPJ")]) {
      expect(r.ok).toBe(pode);
      if (!r.ok) expect(r.erro).toContain("Só a Controladoria e o administrador");
    }
    expect(m.upsert).toHaveBeenCalledTimes(pode ? 2 : 0);
  });

  it("o setor que só vê o painel pelo “Também em…” não mexe", async () => {
    m.setoresDaTela = ["controladoria", "societario"];
    como("SECTOR_ADMIN", ["societario"]);
    expect((await salvarModelo(null, dados)).ok).toBe(false);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("assinatura em somente leitura barra", async () => {
    como("SECTOR_ADMIN", ["controladoria"], true);
    expect((await salvarModelo(null, dados)).ok).toBe(false);
  });
});

describe("gravar", () => {
  it("cria com chave nova, no escritório de quem pede, e audita", async () => {
    expect(await salvarModelo(null, dados)).toEqual({ ok: true });
    const arg = m.upsert.mock.calls[0][0];
    expect(arg.create).toMatchObject({ tenantId: "t1", label: "Troca de contador", requiresContract: true, deletedAt: null, updatedById: "u1" });
    expect(arg.where.tenantId_key).toEqual({ tenantId: "t1", key: arg.create.key });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "handoff.template.create", metadata: { nome: "Troca de contador", exigeContrato: true } }));
  });

  it("edita o de fábrica pela chave dele, e recusa chave que não existe", async () => {
    expect((await salvarModelo("BAIXA_CNPJ", dados)).ok).toBe(true);
    expect(m.upsert.mock.calls[0][0].where.tenantId_key.key).toBe("BAIXA_CNPJ");
    expect((await salvarModelo("NAO_EXISTE", dados)).ok).toBe(false);
    expect(m.upsert).toHaveBeenCalledTimes(1);
  });

  it("excluir guarda o modelo como estava, marcado; restaurar devolve", async () => {
    expect((await excluirModelo("SETUP_MIGRACAO")).ok).toBe(true);
    const gravado = m.upsert.mock.calls[0][0].create;
    expect(gravado).toMatchObject({ key: "SETUP_MIGRACAO", label: "Setup de migração de cliente", requiresContract: true });
    expect(gravado.deletedAt).toBeInstanceOf(Date);

    m.linhas = [gravado];
    expect((await excluirModelo("SETUP_MIGRACAO")).ok).toBe(false);
    expect((await restaurarModelo("SETUP_MIGRACAO")).ok).toBe(true);
    expect(m.upsert.mock.calls[1][0].update).toMatchObject({ deletedAt: null, requiresContract: true });
  });
});
