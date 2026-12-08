import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// O que se testa: nenhuma consulta da tela lê a base inteira. A da empresa
// filtra pela empresa; a busca em todas não filtra empresa, mas tem teto.

const person = {
  findMany: vi.fn<(args: unknown) => Promise<unknown[]>>(async () => []),
  count: vi.fn<(args: unknown) => Promise<number>>(async () => 0),
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ person }) }));
// O módulo dos Colaboradores, ligado, no setor do CTX: o recorte da equipe
// (scopedPersonWhere, MEL-1141) pergunta por ele.
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setorDoModulo: async () => "dp", setoresDoModulo: async () => ["dp"] }));
// A situação do dia vem do DP (08/12/2026, BUG-1273): quem está de férias ou afastado no dia.
const noDp = vi.hoisted(() => ({ mapa: new Map<string, "EM_FERIAS" | "AFASTADO">(), dia: "" }));
vi.mock("@/lib/dp/cicloServidor", () => ({
  situacoesNoDiaDoDp: vi.fn(async (_t: string, _ids: string[], dia: string) => {
    noDp.dia = dia;
    return noDp.mapa;
  }),
}));

const { buscarEmTodasAsEmpresas, colaboradoresDaEmpresa, lerResumoDaEmpresa } = await import("./consultas");
const { LIMITE_DA_BUSCA } = await import("./busca");

const CTX: AuthContext = {
  userId: "u1",
  tenantId: "t1",
  homeTenantId: "t1",
  role: "SECTOR_USER",
  sectors: ["dp"],
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
} as AuthContext;

type Args = { where: Record<string, unknown>; take?: number; skip?: number; select?: Record<string, unknown> };
const args = (fn: typeof person.findMany | typeof person.count, n = 0) => fn.mock.calls[n][0] as Args;

beforeEach(() => {
  person.findMany.mockClear();
  person.count.mockClear();
  noDp.mapa = new Map();
});

describe("colaboradoresDaEmpresa", () => {
  // Desde 06/12/2026 (MEL-1141) a equipe do escritório entra: é o quadro da
  // empresa do escritório. Quem é do DP (o setor dos Colaboradores) a vê.
  it("lê uma página da empresa escolhida, com a equipe para quem é do DP", async () => {
    await colaboradoresDaEmpresa(CTX, "emp1", { kind: "ativos" }, { numero: 3, tamanho: 50 });
    const a = args(person.findMany);
    expect(a.where).toEqual({ tenantId: "t1", type: "COLABORADOR", currentCompanyId: "emp1", active: true });
    expect(a.take).toBe(50);
    expect(a.skip).toBe(100);
  });

  it("quem não alcança os Colaboradores (um setor, dois setores) não vê a equipe", async () => {
    for (const sectors of [["fiscal"], ["fiscal", "contabil"]]) {
      person.findMany.mockClear();
      await colaboradoresDaEmpresa({ ...CTX, sectors }, "emp1", { kind: "ativos" }, { numero: 1, tamanho: 50 });
      expect(args(person.findMany).where, sectors.join("+")).toMatchObject({ tenantId: "t1", isInternal: false });
    }
  });

  it("conta ativos e inativos da empresa para as abas de situação, com qualquer filtro (MEL-1206)", async () => {
    for (const kind of ["ativos", "todos"] as const) {
      person.count.mockClear();
      await colaboradoresDaEmpresa(CTX, "emp1", { kind }, { numero: 1, tamanho: 50 });
      expect(person.count).toHaveBeenCalledTimes(3);
      expect(args(person.count, 1).where).toMatchObject({ currentCompanyId: "emp1", active: true });
      expect(args(person.count, 2).where).toMatchObject({ currentCompanyId: "emp1", active: false });
    }
  });
});

describe("lerResumoDaEmpresa", () => {
  it("lê só a empresa, e só os campos que o resumo usa (o id, para a situação do dia)", async () => {
    person.findMany.mockResolvedValueOnce([
      { id: "p1", employmentStatus: "ATIVO", active: true, admissionDate: null, dismissalDate: null },
      { id: "p2", employmentStatus: "ATIVO", active: true, admissionDate: null, dismissalDate: null },
    ]);
    noDp.mapa = new Map([["p2", "EM_FERIAS"]]);
    const r = await lerResumoDaEmpresa(CTX, "emp1", new Date("2026-10-14T15:00:00.000Z"));
    const a = args(person.findMany);
    expect(a.where).toEqual({ tenantId: "t1", type: "COLABORADOR", currentCompanyId: "emp1" });
    expect(Object.keys(a.select ?? {}).sort()).toEqual(["active", "admissionDate", "dismissalDate", "employmentStatus", "id"]);
    expect(r).toMatchObject({ ativos: 1, emFerias: 1 });
    expect(noDp.dia).toBe("2026-10-14");
  });

  it("o 'Em férias' e o 'Afastado' gravados sem nada no DP contam como ativos; o DP no dia conta (BUG-1273)", async () => {
    person.findMany.mockResolvedValueOnce([
      { id: "preso-em-ferias", employmentStatus: "EM_FERIAS", active: true, admissionDate: null, dismissalDate: null },
      { id: "preso-afastado", employmentStatus: "AFASTADO", active: true, admissionDate: null, dismissalDate: null },
      { id: "de-ferias", employmentStatus: "ATIVO", active: true, admissionDate: null, dismissalDate: null },
      { id: "afastado", employmentStatus: "ATIVO", active: true, admissionDate: null, dismissalDate: null },
      { id: "em-admissao", employmentStatus: "ADMISSAO_EM_ANDAMENTO", active: true, admissionDate: null, dismissalDate: null },
    ]);
    noDp.mapa = new Map([["de-ferias", "EM_FERIAS"], ["afastado", "AFASTADO"], ["em-admissao", "EM_FERIAS"]]);
    const r = await lerResumoDaEmpresa(CTX, "emp1", new Date("2026-12-08T15:00:00.000Z"));
    expect(r).toMatchObject({ ativos: 2, emFerias: 1, afastados: 1, admissoesEmAndamento: 1 });
  });
});

describe("buscarEmTodasAsEmpresas", () => {
  it("procura em todas as empresas do tenant, com teto de LIMITE + 1", async () => {
    await buscarEmTodasAsEmpresas(CTX, "camila", { kind: "ativos" });
    const a = args(person.findMany);
    expect(a.take).toBe(LIMITE_DA_BUSCA + 1);
    expect(JSON.stringify(a.where)).not.toContain("currentCompanyId");
    expect(a.where).toEqual({
      AND: [
        { tenantId: "t1", type: "COLABORADOR" },
        { OR: [{ name: { contains: "camila" } }] },
        { active: true },
      ],
    });
  });

  it("devolve no máximo o limite e avisa que havia mais", async () => {
    person.findMany.mockResolvedValueOnce(Array.from({ length: LIMITE_DA_BUSCA + 1 }, (_, i) => ({ id: `p${i}` })));
    const r = await buscarEmTodasAsEmpresas(CTX, "a", { kind: "todos" });
    expect(r.itens).toHaveLength(LIMITE_DA_BUSCA);
    expect(r.temMais).toBe(true);
    expect(person.count).toHaveBeenCalledTimes(2);
  });
});
