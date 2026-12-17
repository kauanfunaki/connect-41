import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// O banco simulado, no jeito de ./buscaServidor.test.ts: guarda cada consulta
// (para conferir o tenantId e o teto) e devolve o que o estado manda. O filtro
// de verdade é do banco; aqui se testa o que a lista pede a ele e o que faz
// com a resposta.
type Args = { where?: Record<string, unknown>; take?: number; orderBy?: unknown };
type Chamada = { tabela: string; args: Args };
const chamadas: Chamada[] = [];
const estado = {
  empresas: [] as { id: string; name: string; displayName: string | null; cnpj: string | null }[],
  total: 0,
  pastas: [] as unknown[],
  porPasta: [] as unknown[],
  envios: [] as unknown[],
  doConnect: new Map<string, number>(),
  semIndice: false,
};

function registrar<T>(tabela: string, resposta: (args: Args) => T) {
  return async (args: Args) => {
    chamadas.push({ tabela, args });
    return resposta(args);
  };
}

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    company: {
      // Como o banco, devolve no máximo o `take` pedido.
      findMany: registrar("company", (args) => estado.empresas.slice(0, args.take ?? estado.empresas.length)),
      count: registrar("company.count", () => estado.total),
    },
    driveFolder: { findMany: registrar("driveFolder", () => estado.pastas) },
    // As listas de setores (MIG-1120): saem das pastas do estado.
    driveFolderSector: {
      findMany: registrar("driveFolderSector", () =>
        (estado.pastas as { id: string; setores: string[] }[]).flatMap((p) => p.setores.map((sectorCode) => ({ folderId: p.id, sectorCode })))
      ),
    },
    driveFile: {
      groupBy: registrar("driveFile.groupBy", () => estado.porPasta),
      findMany: registrar("driveFile", () => estado.envios),
    },
    // A conta por pasta com o índice de cobertura forçado (MEL-1155): o primeiro valor é o tenantId.
    $queryRaw: async (sql: TemplateStringsArray, ...valores: unknown[]) => {
      chamadas.push({ tabela: "$queryRaw", args: { where: { tenantId: valores.find((v) => typeof v === "string"), sql: sql.join("?") } } });
      if (estado.semIndice) throw new Error("Key 'drive_files_tenantId_folderId_deletedAt_createdAt_sizeBytes_idx' doesn't exist in table 'a'");
      return (estado.porPasta as { folderId: string; _count: { _all: number }; _max: { createdAt: Date | null } }[]).map((g) => ({
        folderId: g.folderId,
        arquivos: BigInt(g._count._all),
        ultimo: g._max.createdAt,
      }));
    },
    driveFolderSeen: { findMany: registrar("driveFolderSeen", () => []) },
  }),
}));
vi.mock("./doConnect", () => ({
  totaisDoConnect: async (_ctx: unknown, ids: string[]) => {
    chamadas.push({ tabela: "doConnect", args: { where: { ids } } });
    return estado.doConnect;
  },
}));

const { empresasDaBusca, empresasDosArquivos } = await import("./empresas");

const AGORA = new Date("2026-11-16T15:00:00Z");
const ontem = new Date(AGORA.getTime() - 86_400_000);

const ctx = (role: AuthContext["role"], sectors: string[] = []): AuthContext => ({
  userId: "u",
  tenantId: "t",
  homeTenantId: "t",
  role,
  sectors,
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
});

const empresa = (id: string, name: string, displayName: string | null = null) => ({ id, name, displayName, cnpj: null });

const pasta = (id: string, companyId: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  parentId: null,
  companyId,
  setores: [],
  systemKey: null,
  sharedWithPortal: false,
  deletedAt: null,
  ...extra,
});

beforeEach(() => {
  chamadas.length = 0;
  estado.empresas = [];
  estado.total = 0;
  estado.pastas = [];
  estado.porPasta = [];
  estado.envios = [];
  estado.doConnect = new Map();
  estado.semIndice = false;
});

describe("empresasDaBusca — o grupo Empresas do resultado", () => {
  it("texto curto demais: nem vai ao banco", async () => {
    expect(await empresasDaBusca(ctx("ADMIN"), { termo: " a ", limite: 8 })).toEqual({ itens: [], total: 0 });
    expect(chamadas).toEqual([]);
  });

  it("pede ao banco só o limite, em ordem, e conta quantas batem ao todo", async () => {
    estado.empresas = Array.from({ length: 30 }, (_, i) => empresa(`e${i}`, `Empresa ${String(i).padStart(2, "0")}`));
    estado.total = 30;
    const r = await empresasDaBusca(ctx("ADMIN"), { termo: "empresa", limite: 8, agora: AGORA });
    expect(r.itens).toHaveLength(8);
    expect(r.total).toBe(30);
    const consulta = chamadas.find((c) => c.tabela === "company")?.args;
    expect(consulta).toMatchObject({ take: 8, orderBy: [{ name: "asc" }, { id: "asc" }] });
    // A conta dos documentos é só das empresas que voltaram.
    expect(chamadas.find((c) => c.tabela === "doConnect")?.args.where).toEqual({ ids: r.itens.map((e) => e.id) });
  });

  it("o limite nunca passa de 40, venha o que vier", async () => {
    estado.empresas = Array.from({ length: 60 }, (_, i) => empresa(`e${i}`, `Empresa ${i}`));
    estado.total = 60;
    const r = await empresasDaBusca(ctx("ADMIN"), { termo: "empresa", limite: 9999, agora: AGORA });
    expect(chamadas.find((c) => c.tabela === "company")?.args.take).toBe(40);
    expect(r.itens).toHaveLength(40);
    await empresasDaBusca(ctx("ADMIN"), { termo: "empresa", limite: 0, agora: AGORA });
    expect(chamadas.filter((c) => c.tabela === "company").at(-1)?.args.take).toBe(1);
  });

  it("toda consulta leva o tenantId, e a de empresas é a regra do termo", async () => {
    estado.empresas = [empresa("e1", "Padaria Central Ltda")];
    estado.total = 1;
    await empresasDaBusca(ctx("SECTOR_USER", ["fiscal"]), { termo: "12.345", limite: 8, agora: AGORA });
    for (const c of chamadas.filter((x) => x.tabela !== "doConnect")) expect(c.args.where?.tenantId).toBe("t");
    const where = chamadas.find((c) => c.tabela === "company")?.args.where;
    expect(where).toEqual(chamadas.find((c) => c.tabela === "company.count")?.args.where);
    expect(where?.OR).toEqual(expect.arrayContaining([{ name: { contains: "12.345" } }, { cnpj: { contains: "12345" } }]));
    // Acha também a inativa, como a busca de empresa de antes.
    expect(where).not.toHaveProperty("status");
  });

  it("conta só as pastas que quem pede vê, e põe na frente quem tem envio novo do cliente", async () => {
    estado.empresas = [empresa("e1", "Alfa Ltda"), empresa("e2", "Beta Ltda", "Beta")];
    estado.total = 2;
    estado.pastas = [
      pasta("fiscal-1", "e1"),
      pasta("dp-1", "e1", { setores: ["dp"] }),
      pasta("enviados-2", "e2", { systemKey: "enviados" }),
    ];
    estado.porPasta = [
      { folderId: "fiscal-1", _count: { _all: 3 }, _max: { createdAt: ontem } },
      { folderId: "dp-1", _count: { _all: 5 }, _max: { createdAt: ontem } },
      { folderId: "enviados-2", _count: { _all: 1 }, _max: { createdAt: ontem } },
    ];
    estado.envios = [{ folderId: "enviados-2", createdAt: ontem }];
    estado.doConnect = new Map([["e1", 2]]);
    const r = await empresasDaBusca(ctx("SECTOR_USER", ["fiscal"]), { termo: "ltda", limite: 8, agora: AGORA });
    expect(r.itens.map((e) => [e.nome, e.documentos, e.novos])).toEqual([
      ["Beta", 1, 1],
      ["Alfa Ltda", 5, 0],
    ]);
    expect(r.itens[0].pastaDeEnviados).toBe("enviados-2");
  });

  it("nada bate: lista vazia, sem contar documento nenhum", async () => {
    const r = await empresasDaBusca(ctx("ADMIN"), { termo: "nada", limite: 8, agora: AGORA });
    expect(r).toEqual({ itens: [], total: 0 });
    expect(chamadas.map((c) => c.tabela).sort()).toEqual(["company", "company.count"]);
  });
});

describe("a conta por pasta (MEL-1155)", () => {
  const cenario = () => {
    estado.empresas = [empresa("e1", "Alfa Ltda"), empresa("e2", "Beta Ltda")];
    estado.total = 2;
    estado.pastas = [pasta("fiscal-1", "e1"), pasta("fiscal-2", "e2")];
    estado.porPasta = [
      { folderId: "fiscal-1", _count: { _all: 3 }, _max: { createdAt: ontem } },
      { folderId: "fiscal-2", _count: { _all: 7 }, _max: { createdAt: AGORA } },
    ];
  };

  it("vai ao banco com o índice de cobertura forçado, e não pelo groupBy", async () => {
    cenario();
    const r = await empresasDosArquivos(ctx("ADMIN"), { pagina: 1, agora: AGORA });
    const sql = chamadas.find((c) => c.tabela === "$queryRaw")?.args.where?.sql as string;
    expect(sql).toContain("FORCE INDEX");
    expect(chamadas.some((c) => c.tabela === "driveFile.groupBy")).toBe(false);
    // Sem coluna escolhida, pelo nome (MEL-1418).
    expect(r.itens.map((e) => [e.nome, e.documentos])).toEqual([["Alfa Ltda", 3], ["Beta Ltda", 7]]);
  });

  it("sem o índice no banco, conta pelo groupBy, com o mesmo resultado", async () => {
    cenario();
    estado.semIndice = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await empresasDosArquivos(ctx("ADMIN"), { pagina: 1, agora: AGORA });
    expect(chamadas.some((c) => c.tabela === "driveFile.groupBy")).toBe(true);
    expect(r.itens.map((e) => [e.nome, e.documentos])).toEqual([["Alfa Ltda", 3], ["Beta Ltda", 7]]);
  });

  it("pela coluna Arquivos ou Último arquivo, conta todas e ordena", async () => {
    cenario();
    const r = await empresasDosArquivos(ctx("ADMIN"), { pagina: 1, ordem: { por: "arquivos", sentido: "desc" }, agora: AGORA });
    expect(r.itens.map((e) => e.nome)).toEqual(["Beta Ltda", "Alfa Ltda"]);
  });
});

describe("empresasDosArquivos — a lista do início", () => {
  it("só as ativas do escritório, 25 por página, e só as da página têm os arquivos contados (BUG-1419)", async () => {
    estado.empresas = Array.from({ length: 60 }, (_, i) => empresa(`e${i}`, `Empresa ${String(i).padStart(2, "0")}`));
    const r = await empresasDosArquivos(ctx("ADMIN"), { pagina: 2, agora: AGORA });
    expect(chamadas.find((c) => c.tabela === "company")?.args.where).toEqual({ tenantId: "t", status: "ACTIVE" });
    expect(r).toMatchObject({ pagina: 2, paginas: 3, total: 60, comNovidade: 0 });
    expect(r.itens.map((e) => e.nome)).toEqual(Array.from({ length: 25 }, (_, i) => `Empresa ${i + 25}`));
    expect(chamadas.find((c) => c.tabela === "doConnect")?.args.where).toEqual({ ids: r.itens.map((e) => e.id) });
    const contadas = chamadas.find((c) => c.tabela === "driveFolder")?.args.where?.companyId as { in: string[] };
    expect(contadas.in).toHaveLength(25);
  });

  it("o envio que ninguém abriu põe a empresa na frente, sem ler a árvore do escritório", async () => {
    estado.empresas = [empresa("e1", "Alfa Ltda"), empresa("e2", "Beta Ltda")];
    estado.pastas = [pasta("enviados-2", "e2", { systemKey: "enviados" })];
    estado.envios = [{ folderId: "enviados-2", createdAt: ontem }];
    const r = await empresasDosArquivos(ctx("ADMIN"), { pagina: 1, agora: AGORA });
    expect(r.itens.map((e) => [e.nome, e.novos])).toEqual([["Beta Ltda", 1], ["Alfa Ltda", 0]]);
    expect(r.comNovidade).toBe(1);
  });
});
