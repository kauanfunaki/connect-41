import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import type { PastaDoDrive } from "./regras";

// As faixas do início dos Arquivos (18/12/2026, MEL-1477, H1) com o acesso:
// a pasta que a pessoa deixou de ver some da faixa, sem apagar o guardado.

const m = vi.hoisted(() => ({
  prefs: new Map<string, unknown>(),
  pastas: [] as unknown[],
  empresas: [] as { id: string; name: string; displayName: string | null }[],
}));

vi.mock("@/lib/preferencias/servidor", async (original) => ({
  ...(await original<typeof import("@/lib/preferencias/servidor")>()),
  lerPreferencia: async (_ctx: unknown, chave: string) => m.prefs.get(chave) ?? null,
  gravarPreferencia: async (_ctx: unknown, chave: string, valor: unknown) => {
    m.prefs.set(chave, valor);
    return true;
  },
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFolder: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        (m.pastas as PastaDoDrive[]).filter((p) => where.id.in.includes(p.id) && p.deletedAt === null).map((p) => ({ id: p.id, companyId: p.companyId })),
    },
    company: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => m.empresas.filter((e) => where.id.in.includes(e.id)) },
  }),
}));
vi.mock("./servidor", () => ({ pastasDoEscopo: async (_t: string, companyId: string | null) => (m.pastas as PastaDoDrive[]).filter((p) => p.companyId === companyId) }));

const { atalhosDosArquivos, gravarFixada, registrarAbertura } = await import("./atalhosServidor");
const { CHAVES_DE_PREFERENCIA } = await import("@/lib/preferencias/servidor");

const pasta = (id: string, parentId: string | null, extra: Partial<PastaDoDrive> = {}): PastaDoDrive => ({
  id,
  name: id,
  parentId,
  companyId: "emp",
  setores: [],
  systemKey: null,
  sharedWithPortal: false,
  deletedAt: null,
  ...extra,
});
const ctx = (sectors: string[]): AuthContext => ({
  userId: "u",
  tenantId: "t",
  homeTenantId: "t",
  role: "SECTOR_USER",
  sectors,
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
});

beforeEach(() => {
  m.prefs.clear();
  m.pastas = [
    pasta("Fiscal", null),
    pasta("2026", "Fiscal"),
    pasta("DP", null, { setores: ["dp"] }),
    pasta("Folha", "DP"),
    pasta("Velha", null, { deletedAt: new Date() }),
    pasta("Modelos", null, { companyId: null }),
  ];
  m.empresas = [{ id: "emp", name: "Empresa Exemplo", displayName: null }];
});

describe("atalhosDosArquivos", () => {
  it("mostra o caminho e a empresa; a pasta de outro setor e a da lixeira somem", async () => {
    m.prefs.set(CHAVES_DE_PREFERENCIA.fixadasDosArquivos, [{ tipo: "pasta", id: "2026" }, { tipo: "pasta", id: "Folha" }, { tipo: "empresa", id: "emp" }, { tipo: "empresa", id: "outra" }]);
    m.prefs.set(CHAVES_DE_PREFERENCIA.recentesDosArquivos, [
      { id: "Modelos", em: "2026-12-18T10:00:00Z" },
      { id: "2026", em: "2026-12-18T11:00:00Z" },
      { id: "Velha", em: "2026-12-18T12:00:00Z" },
    ]);
    const doFiscal = await atalhosDosArquivos(ctx(["fiscal"]));
    expect(doFiscal.fixadas.map((a) => [a.tipo, a.titulo, a.onde, a.href])).toEqual([
      ["pasta", "Fiscal › 2026", "Empresa Exemplo", "/arquivos/empresa/emp?pasta=2026"],
      ["empresa", "Empresa Exemplo", "Empresa", "/arquivos/empresa/emp"],
    ]);
    // A "2026" já está nas fixadas; a "Velha" foi para a lixeira.
    expect(doFiscal.recentes.map((a) => [a.titulo, a.onde, a.href])).toEqual([["Modelos", "Pastas do escritório", "/arquivos/internas?pasta=Modelos"]]);

    // Quem é do DP vê a "Folha": o guardado não se perdeu.
    expect((await atalhosDosArquivos(ctx(["dp"]))).fixadas.map((a) => a.titulo)).toContain("DP › Folha");
  });

  it("sem nada guardado, as faixas vêm vazias", async () => {
    expect(await atalhosDosArquivos(ctx(["fiscal"]))).toEqual({ fixadas: [], recentes: [] });
  });
});

describe("gravar", () => {
  it("fixar e registrar a abertura gravam nas preferências da pessoa", async () => {
    expect(await gravarFixada(ctx([]), { tipo: "pasta", id: "2026" }, true)).toEqual({ ok: true, cheia: false });
    expect(m.prefs.get(CHAVES_DE_PREFERENCIA.fixadasDosArquivos)).toEqual([{ tipo: "pasta", id: "2026" }]);
    await registrarAbertura(ctx([]), "2026", new Date("2026-12-18T12:00:00Z"));
    await registrarAbertura(ctx([]), "Fiscal", new Date("2026-12-18T12:30:00Z"));
    await registrarAbertura(ctx([]), "2026", new Date("2026-12-18T13:00:00Z"));
    expect((m.prefs.get(CHAVES_DE_PREFERENCIA.recentesDosArquivos) as { id: string }[]).map((r) => r.id)).toEqual(["2026", "Fiscal"]);
  });
});
