import { beforeEach, describe, expect, it, vi } from "vitest";
import { contarSituacoes, filtrarRegras, lerFiltroDasRegras, ordenarRegras, tiposComRegra, type RegraNaLista } from "./listaDasRegras";

// A tela "Regras das pastas" (17/12/2026, FUN-1420): a busca e os filtros, e o
// que cada pessoa vê, partindo das regras e subindo pelos pais.

const regra = (id: string, m: Partial<RegraNaLista> = {}): RegraNaLista => ({
  id, pastaId: `p-${id}`, caminho: "Fiscal › Notas", empresa: { id: "e1", nome: "Padaria Exemplo", logoUrl: null }, tipo: "nfs", ativa: true, podeConfigurar: true, ultimaEm: null, paraRevisar: 0, ...m,
});
const LISTA = [
  regra("a"),
  regra("b", { empresa: null, caminho: "BPO › Contratos", tipo: "contrato", ativa: false }),
  regra("c", { empresa: { id: "e2", nome: "Açougue Exemplo", logoUrl: null }, tipo: "folha", paraRevisar: 3 }),
];
const ids = (f: Parameters<typeof lerFiltroDasRegras>[0]) => filtrarRegras(LISTA, lerFiltroDasRegras(f)).map((r) => r.id);

describe("busca e filtros", () => {
  it("acha pela empresa, pela pasta e pelo que a regra faz, sem acento e em qualquer ordem", () => {
    expect(ids({ search: "acougue" })).toEqual(["c"]);
    expect(ids({ search: "contratos bpo" })).toEqual(["b"]);
    expect(ids({ search: "escritório" })).toEqual(["b"]);
    expect(ids({ search: "folha de pagamento" })).toEqual(["c"]);
    expect(ids({})).toEqual(["a", "b", "c"]);
  });
  it("tipo, empresa e situação; valor estranho na URL é ignorado", () => {
    expect(ids({ tipo: "nfs" })).toEqual(["a"]);
    expect(ids({ empresa: "escritorio" })).toEqual(["b"]);
    expect(ids({ situacao: "revisao" })).toEqual(["c"]);
    expect(ids({ situacao: "desligadas" })).toEqual(["b"]);
    expect(ids({ tipo: "x", situacao: ["y"] })).toHaveLength(3);
  });
  it("a contagem das abas respeita os outros filtros, e as que pedem revisão vêm primeiro", () => {
    expect(contarSituacoes(LISTA, lerFiltroDasRegras({ situacao: "revisao" }))).toEqual({ todas: 3, ligadas: 2, desligadas: 1, revisao: 1 });
    expect(contarSituacoes(LISTA, lerFiltroDasRegras({ tipo: "nfs" })).todas).toBe(1);
    expect(ordenarRegras(LISTA).map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(tiposComRegra(LISTA).map((t) => t.value)).toEqual(["nfs", "contrato", "folha"]);
  });
});

const m = vi.hoisted(() => ({ pastas: [] as Record<string, unknown>[], lidas: [] as string[][], regras: [] as unknown[], garantiu: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFolderRule: { findMany: async () => m.regras },
    driveRuleRun: {
      groupBy: async ({ _count }: { _count?: unknown }) => (_count ? [{ ruleId: "r1", _count: { _all: 2 } }] : [{ ruleId: "r1", _max: { createdAt: new Date("2026-12-17T12:00:00Z") } }]),
    },
    company: {
      findMany: async () => [{ id: "emp", name: "Empresa Exemplo", displayName: null, logoUrl: null }],
      findFirst: async ({ where }: { where: { id: string } }) => (where.id === "emp" ? { id: "emp" } : null),
    },
  }),
}));
vi.mock("@/lib/drive/servidor", () => ({
  garantirPastasDaEmpresa: m.garantiu,
  lerPastas: async (where: { id?: { in: string[] }; companyId?: string | null; parentId?: string | null }) => {
    if (where.id) {
      m.lidas.push(where.id.in);
      return m.pastas.filter((p) => where.id!.in.includes(p.id as string));
    }
    return m.pastas.filter((p) => p.companyId === where.companyId && p.parentId === where.parentId && !p.deletedAt);
  },
}));
vi.mock("./servidor", () => ({ pastasComRegra: async () => new Set(["notas"]) }));
const { nivelDePastas, regrasDoEscritorio } = await import("./listaServidor");

const pasta = (id: string, parentId: string | null, extra: Record<string, unknown> = {}) => ({ id, name: id, parentId, companyId: "emp", setores: [], systemKey: null, sharedWithPortal: false, deletedAt: null, ...extra });
const quem = (role: string, sectors: string[]) => ({ tenantId: "t", userId: "u", role, sectors, subscriptionReadOnly: false }) as never;

describe("o que cada pessoa alcança", () => {
  beforeEach(() => {
    m.lidas = [];
    m.garantiu.mockClear();
    m.pastas = [
      pasta("fiscal", null, { setores: ["fiscal"] }), pasta("notas", "fiscal"), pasta("dp", null, { setores: ["dp"] }),
      pasta("lixo", null, { deletedAt: new Date() }), pasta("bpo", null, { companyId: null, setores: ["bpo"] }), pasta("outra", null),
    ];
    m.regras = [["r1", "notas"], ["r2", "dp"], ["r3", "lixo"], ["r4", "bpo"]].map(([id, folderId]) => ({ id, folderId, tipo: "nfs", ativa: true }));
  });

  it("só as regras das pastas que a pessoa vê, sem ler a árvore", async () => {
    const regras = await regrasDoEscritorio(quem("SECTOR_ADMIN", ["fiscal"]));
    expect(regras).toEqual([
      expect.objectContaining({ id: "r1", caminho: "fiscal › notas", empresa: { id: "emp", nome: "Empresa Exemplo", logoUrl: null }, podeConfigurar: true, paraRevisar: 2, ultimaEm: "2026-12-17T12:00:00.000Z" }),
    ]);
    // Duas consultas: as pastas das regras e os pais delas.
    expect(m.lidas).toEqual([["notas", "dp", "lixo", "bpo"], ["fiscal"]]);
    expect((await regrasDoEscritorio(quem("SECTOR_USER", ["bpo"]))).map((r) => [r.id, r.podeConfigurar])).toEqual([["r4", false]]);
    expect((await regrasDoEscritorio(quem("ADMIN", []))).map((r) => r.id).sort()).toEqual(["r1", "r2", "r4"]);
  });

  it("andar pelas pastas: só as visíveis, e só quem coordena escolhe", async () => {
    const gestor = quem("SECTOR_ADMIN", ["fiscal"]);
    expect(await nivelDePastas(gestor, "emp", null)).toMatchObject({ caminho: [], podeEscolher: false, pastas: [{ id: "fiscal" }, { id: "outra" }] });
    expect(m.garantiu).toHaveBeenCalledOnce();
    expect(await nivelDePastas(gestor, "emp", "fiscal")).toEqual({ caminho: [{ id: "fiscal", nome: "fiscal" }], podeEscolher: true, pastas: [{ id: "notas", nome: "notas", comRegra: true }] });
    expect(await nivelDePastas(gestor, "emp", "dp")).toBeNull();
    expect(await nivelDePastas(gestor, "empresa-de-outro", null)).toBeNull();
    // A pasta de outro lugar não abre pelo endereço da empresa.
    expect(await nivelDePastas(quem("ADMIN", []), "emp", "bpo")).toBeNull();
    expect((await nivelDePastas(quem("ADMIN", []), null, null))!.pastas.map((p) => p.id)).toEqual(["bpo"]);
  });
});
