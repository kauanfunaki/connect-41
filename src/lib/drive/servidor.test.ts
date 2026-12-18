import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// O banco simulado: as pastas do escopo e o arquivo que o findFirst acharia.
// O filtro de empresa do findFirst é do banco; aqui se testa o que vem depois
// dele — o caminho da pasta decide se o cliente (ou a pessoa da equipe) vê.
const estado: { pastas: unknown[]; arquivo: unknown; pasta: unknown } = { pastas: [], arquivo: null, pasta: null };

// Os arquivos da pasta aberta (10/11/2026): `count` diz o total da pasta e
// `findMany` devolve uma linha por arquivo da fatia pedida — o que se confere
// é o `skip`/`take`/`orderBy` que chega ao banco.
const banco = vi.hoisted(() => ({ total: 0, count: vi.fn(), findMany: vi.fn(), acessos: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFolder: {
      findMany: async () => estado.pastas,
      findFirst: async () => estado.pasta,
      createMany: async () => ({ count: 0 }),
    },
    // As listas de setores (MIG-1120): saem das pastas do estado.
    driveFolderSector: {
      findMany: async () =>
        (estado.pastas as { id: string; setores: string[] }[]).flatMap((p) => p.setores.map((sectorCode) => ({ folderId: p.id, sectorCode }))),
    },
    driveFolderSeen: { upsert: async () => ({}) },
    driveTemplateFolder: { count: async () => 1, findMany: async () => [] },
    company: { findFirst: async () => ({ id: "emp", name: "Empresa", displayName: null }) },
    driveFile: {
      findFirst: async () => estado.arquivo,
      count: banco.count,
      findMany: banco.findMany,
      groupBy: async () => [],
      aggregate: async () => ({ _count: { _all: banco.total }, _sum: { sizeBytes: 0 } }),
    },
    driveFileAccess: { groupBy: banco.acessos },
  }),
}));

vi.mock("@/lib/sectors", () => ({ getAllSectors: async () => [] }));
// As regras da pasta (FUN-1335) têm o teste delas (./regrasDaPasta/servidor.test.ts): aqui não há
// nenhuma, e a contagem de consultas abaixo é só a da pasta.
vi.mock("./regrasDaPasta/servidor", async (original) => ({ ...(await original<typeof import("./regrasDaPasta/servidor")>()), regrasDaPastaNaTela: async () => null, situacoesDosArquivos: async () => new Map(), pastasComRegra: async () => new Set() }));

const { arquivoParaOCliente, gravarSetoresDaPasta, navegadorDaEquipe, navegadorDoCliente, pastaParaAEquipe } = await import("./servidor");

const pasta = (id: string, parentId: string | null, extra: Record<string, unknown> = {}) => ({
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

const arquivoEm = (folderId: string) => ({
  id: "arq",
  name: "guia.pdf",
  mimeType: "application/pdf",
  storageKey: "t/x.pdf",
  folderId,
  folder: { companyId: "emp" },
});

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

beforeEach(() => {
  estado.pastas = [
    pasta("guias", null, { sharedWithPortal: true }),
    pasta("2026", "guias"),
    pasta("fiscal", null),
    pasta("velha", null, { sharedWithPortal: true, deletedAt: new Date() }),
    pasta("dentro-da-velha", "velha"),
    pasta("dp", null, { setores: ["dp"] }),
    pasta("holerites", "dp"),
  ];
  estado.arquivo = null;
  estado.pasta = null;
});

describe("arquivoParaOCliente", () => {
  it("entrega o arquivo de pasta compartilhada, inclusive em subpasta dela", async () => {
    estado.arquivo = arquivoEm("2026");
    expect(await arquivoParaOCliente("t", ["emp"], "arq")).toMatchObject({ id: "arq" });
  });

  it("não entrega arquivo de pasta que não foi compartilhada", async () => {
    estado.arquivo = arquivoEm("fiscal");
    expect(await arquivoParaOCliente("t", ["emp"], "arq")).toBeNull();
  });

  it("não entrega nada de pasta na lixeira, nem de dentro dela", async () => {
    estado.arquivo = arquivoEm("dentro-da-velha");
    expect(await arquivoParaOCliente("t", ["emp"], "arq")).toBeNull();
  });

  it("arquivo que o banco não achou (outra empresa, lixeira) é null", async () => {
    estado.arquivo = null;
    expect(await arquivoParaOCliente("t", ["emp"], "arq")).toBeNull();
  });

  it("arquivo de pasta interna (sem empresa) nunca vai para o cliente", async () => {
    estado.arquivo = { ...arquivoEm("guias"), folder: { companyId: null } };
    expect(await arquivoParaOCliente("t", ["emp"], "arq")).toBeNull();
  });
});

describe("pastaParaAEquipe", () => {
  it("pasta do DP: só para o DP e para quem vê tudo", async () => {
    estado.pasta = pasta("holerites", "dp");
    expect(await pastaParaAEquipe(ctx("SECTOR_USER", ["fiscal"]), "holerites")).toBeNull();
    expect(await pastaParaAEquipe(ctx("SECTOR_USER", ["dp"]), "holerites")).not.toBeNull();
    expect(await pastaParaAEquipe(ctx("READONLY"), "holerites")).not.toBeNull();
  });

  it("pasta na lixeira (ou dentro de uma) some para a equipe também", async () => {
    estado.pasta = pasta("dentro-da-velha", "velha");
    expect(await pastaParaAEquipe(ctx("ADMIN"), "dentro-da-velha")).toBeNull();
  });

  it("devolve o caminho completo, que é o que as ações conferem", async () => {
    estado.pasta = pasta("2026", "guias");
    const alvo = await pastaParaAEquipe(ctx("SECTOR_USER", ["bpo"]), "2026");
    expect(alvo?.caminho.map((p) => p.id)).toEqual(["guias", "2026"]);
  });
});

// Pasta com mais de um setor (11/12/2026, MIG-1120, passo B), com o perfil de
// quem tem um ou dois setores — a conta de administrador vê tudo e esconde o erro.
describe("pasta com lista de setores, para perfil restrito", () => {
  beforeEach(() => {
    estado.pastas = [
      pasta("fiscal", null),
      pasta("contrato", null, { setores: ["controladoria", "societario"] }),
      pasta("debitos", null, { setores: ["societario", "fiscal"] }),
      pasta("parcelamentos", "debitos"),
      pasta("controladoria", null, { setores: ["controladoria"] }),
      pasta("internos", "controladoria", { setores: ["societario", "fiscal"] }),
    ];
    // A pasta aberta, sem arquivos.
    banco.total = 0;
    banco.count.mockReset().mockResolvedValue(0);
    banco.findMany.mockReset().mockResolvedValue([]);
    banco.acessos.mockReset().mockResolvedValue([]);
  });

  const raizes = async (c: AuthContext) => (await navegadorDaEquipe(c, "emp", null))!.subpastas.map((p) => p.id).sort();

  it("no primeiro nível, cada perfil vê só as pastas de um setor seu (ou abertas)", async () => {
    expect(await raizes(ctx("SECTOR_USER", ["fiscal"]))).toEqual(["debitos", "fiscal"]);
    expect(await raizes(ctx("SECTOR_USER", ["societario"]))).toEqual(["contrato", "debitos", "fiscal"]);
    expect(await raizes(ctx("SECTOR_USER", ["controladoria"]))).toEqual(["contrato", "controladoria", "fiscal"]);
    expect(await raizes(ctx("SECTOR_USER", ["dp", "fiscal"]))).toEqual(["debitos", "fiscal"]);
    expect(await raizes(ctx("ADMIN"))).toEqual(["contrato", "controladoria", "debitos", "fiscal"]);
  });

  it("a pasta leva a lista inteira para o selo, na ordem do rótulo", async () => {
    const nav = await navegadorDaEquipe(ctx("SECTOR_USER", ["fiscal"]), "emp", null);
    expect(nav!.subpastas.find((p) => p.id === "debitos")!.setores).toEqual([
      { code: "fiscal", label: "fiscal" },
      { code: "societario", label: "societario" },
    ]);
    expect(nav!.subpastas.find((p) => p.id === "fiscal")!.setores).toEqual([]);
  });

  it("subpasta herda a lista de cima: o Fiscal abre e mexe em Parcelamentos; o BPO, não", async () => {
    estado.pasta = pasta("parcelamentos", "debitos");
    const fiscal = await pastaParaAEquipe(ctx("SECTOR_USER", ["fiscal"]), "parcelamentos");
    expect(fiscal?.caminho.map((p) => p.id)).toEqual(["debitos", "parcelamentos"]);
    expect(fiscal?.caminho[0].setores).toEqual(["societario", "fiscal"]);
    expect(await pastaParaAEquipe(ctx("SECTOR_USER", ["bpo"]), "parcelamentos")).toBeNull();
    expect((await navegadorDaEquipe(ctx("SECTOR_USER", ["fiscal"]), "emp", "parcelamentos"))!.podeMexer).toBe(true);
  });

  it("duas listas no caminho: precisa de um setor de cada", async () => {
    estado.pasta = pasta("internos", "controladoria", { setores: ["societario", "fiscal"] });
    expect(await pastaParaAEquipe(ctx("SECTOR_USER", ["controladoria"]), "internos")).toBeNull();
    expect(await pastaParaAEquipe(ctx("SECTOR_USER", ["fiscal"]), "internos")).toBeNull();
    const dois = await pastaParaAEquipe(ctx("SECTOR_USER", ["controladoria", "fiscal"]), "internos");
    expect(dois?.pasta.setores).toEqual(["societario", "fiscal"]);
  });

  it("a Diretoria (READONLY) vê a pasta de lista e não mexe", async () => {
    const nav = await navegadorDaEquipe(ctx("READONLY"), "emp", "contrato");
    expect(nav).not.toBeNull();
    expect(nav!.podeMexer).toBe(false);
  });
});

describe("arquivos da pasta aberta, por página", () => {
  const linha = (i: number) => ({
    id: `a${i}`,
    name: `arquivo-${i}.pdf`,
    sizeBytes: 1,
    mimeType: "application/pdf",
    createdAt: new Date("2026-11-10T12:00:00Z"),
    expiresAt: null,
    folderId: "fiscal",
    uploadedByPortalUserId: null,
    uploadedByUser: null,
    uploadedByPortal: null,
  });

  beforeEach(() => {
    banco.total = 250;
    banco.count.mockReset().mockImplementation(async () => banco.total);
    banco.findMany.mockReset().mockImplementation(async ({ skip, take }: { skip: number; take: number }) =>
      Array.from({ length: Math.max(0, Math.min(take, banco.total - skip)) }, (_, i) => linha(skip + i))
    );
    banco.acessos.mockReset().mockImplementation(async () => []);
  });

  it("equipe: 100 por página, por nome e id, e o total da pasta", async () => {
    const dados = await navegadorDaEquipe(ctx("ADMIN"), null, "fiscal", 3);
    expect(banco.count).toHaveBeenCalledWith({ where: { tenantId: "t", folderId: "fiscal", deletedAt: null } });
    expect(banco.findMany).toHaveBeenCalledTimes(1);
    expect(banco.findMany.mock.calls[0][0]).toMatchObject({
      where: { tenantId: "t", folderId: "fiscal", deletedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: 200,
      take: 100,
    });
    expect(dados?.paginacao).toEqual({ pagina: 3, total: 250, porPagina: 100 });
    expect(dados?.arquivos).toHaveLength(50);
    // As pastas não paginam: as filhas vêm em toda página.
    expect(dados?.subpastas).toEqual([]);
  });

  // MEL-1155: os acessos do cliente vêm de um groupBy só, pelos arquivos da página.
  it("equipe: quantas vezes o cliente abriu cada arquivo, numa consulta só", async () => {
    const ultimo = new Date("2026-12-01T10:00:00Z");
    banco.acessos.mockImplementation(async () => [{ fileId: "a200", _count: { _all: 3 }, _max: { createdAt: ultimo } }]);
    const dados = await navegadorDaEquipe(ctx("ADMIN"), null, "fiscal", 3);
    expect(banco.acessos).toHaveBeenCalledTimes(1);
    expect(banco.acessos.mock.calls[0][0]).toMatchObject({ by: ["fileId"], where: { fileId: { in: expect.arrayContaining(["a200", "a249"]) } } });
    expect(dados?.arquivos[0]).toMatchObject({ id: "a200", acessosDoCliente: 3, ultimoAcessoDoCliente: ultimo.toISOString() });
    expect(dados?.arquivos[1]).toMatchObject({ id: "a201", acessosDoCliente: 0, ultimoAcessoDoCliente: null });
  });

  it("equipe: página além do fim busca de novo a última", async () => {
    const dados = await navegadorDaEquipe(ctx("ADMIN"), null, "fiscal", 9);
    expect(banco.findMany).toHaveBeenCalledTimes(2);
    expect(banco.findMany.mock.calls[1][0]).toMatchObject({ skip: 200, take: 100 });
    expect(dados?.paginacao.pagina).toBe(3);
    expect(dados?.arquivos).toHaveLength(50);
  });

  // O "Quem vê" (04/12/2026, MEL-1065): "O cliente abriu N dos M arquivos."
  it("equipe: na pasta que o cliente vê, conta os arquivos que ele abriu", async () => {
    banco.count.mockImplementation(async ({ where }: { where: { accesses?: unknown } }) => (where.accesses ? 7 : banco.total));
    const noPortal = await navegadorDaEquipe(ctx("ADMIN"), "emp", "guias");
    expect(banco.count).toHaveBeenCalledWith({ where: { tenantId: "t", folderId: "guias", deletedAt: null, accesses: { some: {} } } });
    expect(noPortal?.pasta).toMatchObject({ compartilhada: true, compartilhadaPor: null, abertosPeloCliente: 7 });

    // Pela pasta de cima: conta também, e o "Quem vê" leva até ela.
    const herdada = await navegadorDaEquipe(ctx("ADMIN"), "emp", "2026");
    expect(herdada?.pasta).toMatchObject({ compartilhada: false, compartilhadaPor: "guias", compartilhadaPorId: "guias", abertosPeloCliente: 7 });

    // Só a equipe: nem conta.
    banco.count.mockClear();
    const soDaEquipe = await navegadorDaEquipe(ctx("ADMIN"), "emp", "fiscal");
    expect(soDaEquipe?.pasta?.abertosPeloCliente).toBeNull();
    expect(banco.count).not.toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ accesses: expect.anything() }) }));
  });

  it("equipe: no primeiro nível não há arquivo para contar nem buscar", async () => {
    const dados = await navegadorDaEquipe(ctx("ADMIN"), null, null, 4);
    expect(banco.count).not.toHaveBeenCalled();
    expect(banco.findMany).not.toHaveBeenCalled();
    expect(dados?.paginacao).toEqual({ pagina: 1, total: 0, porPagina: 100 });
    expect(dados?.subpastas.map((p) => p.id)).toEqual(expect.arrayContaining(["guias", "fiscal", "dp"]));
  });

  it("portal: 50 por página, os mais novos primeiro", async () => {
    const dados = await navegadorDoCliente("t", "emp", "guias", "cliente", 2);
    expect(banco.count).toHaveBeenCalledWith({ where: { tenantId: "t", folderId: "guias", deletedAt: null } });
    expect(banco.findMany.mock.calls[0][0]).toMatchObject({
      where: { tenantId: "t", folderId: "guias", deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: 50,
      take: 50,
    });
    expect(dados?.paginacao).toEqual({ pagina: 2, total: 250, porPagina: 50 });
    expect(dados?.arquivos).toHaveLength(50);
    expect(dados?.subpastas.map((p) => p.id)).toEqual(["2026"]);
  });

  // A nota sigilosa (MIG-1120, passo C). Mesmo que o banco devolvesse a coluna,
  // a listagem não a pede nem a repassa; o indicador só vai para a Controladoria.
  describe("nota sigilosa", () => {
    const CIFRADO = "k2:00000000:cifrado-de-teste";
    const COM_NOTA = "a200";

    beforeEach(() => {
      banco.findMany.mockReset().mockImplementation(async (args: { skip: number; take: number; where: { sigilosaCifrada?: unknown } }) => {
        if (args.where.sigilosaCifrada) return [{ id: COM_NOTA }];
        return Array.from({ length: Math.max(0, Math.min(args.take, banco.total - args.skip)) }, (_, i) => ({
          ...linha(args.skip + i),
          sigilosaCifrada: CIFRADO,
          sigilosaEm: new Date(),
        }));
      });
    });

    it("a listagem não pede a coluna e não devolve a nota, nem para a Controladoria", async () => {
      for (const quem of [ctx("ADMIN"), ctx("SECTOR_USER", ["controladoria"]), ctx("SECTOR_USER", ["fiscal"])]) {
        banco.findMany.mockClear();
        const dados = await navegadorDaEquipe(quem, null, "fiscal", 3);
        const daPagina = banco.findMany.mock.calls[0][0] as { select: Record<string, unknown> };
        expect(Object.keys(daPagina.select).filter((k) => k.startsWith("sigilosa"))).toEqual([]);
        expect(JSON.stringify(dados)).not.toContain(CIFRADO);
        expect(JSON.stringify(dados)).not.toContain("sigilosaCifrada");
      }
    });

    it("Controladoria: o indicador e a ação; a consulta do indicador só traz o id", async () => {
      const dados = await navegadorDaEquipe(ctx("SECTOR_USER", ["controladoria"]), null, "fiscal", 3);
      const doIndicador = banco.findMany.mock.calls.find((c) => (c[0] as { where: { sigilosaCifrada?: unknown } }).where.sigilosaCifrada)?.[0];
      expect(doIndicador).toMatchObject({ where: { tenantId: "t", sigilosaCifrada: { not: null } }, select: { id: true } });
      expect(Object.keys((doIndicador as { select: object }).select)).toEqual(["id"]);
      expect(dados?.notaSigilosa).toEqual({ podeEditar: true });
      expect(dados?.arquivos.find((a) => a.id === COM_NOTA)?.temNotaSigilosa).toBe(true);
      expect(dados?.arquivos.find((a) => a.id === "a201")?.temNotaSigilosa).toBe(false);
    });

    it("outros setores (um ou dois) e o administrador fora da Controladoria: nada da nota, nem a consulta", async () => {
      for (const quem of [ctx("SECTOR_USER", ["fiscal"]), ctx("SECTOR_ADMIN", ["fiscal", "dp"]), ctx("ADMIN"), ctx("SUPER_ADMIN")]) {
        banco.findMany.mockClear();
        const dados = await navegadorDaEquipe(quem, null, "fiscal", 3);
        expect(banco.findMany).toHaveBeenCalledTimes(1);
        expect(dados?.notaSigilosa).toBeNull();
        expect(dados?.arquivos.some((a) => a.temNotaSigilosa)).toBe(false);
      }
    });
  });
});

// A setinha ▸ (18/12/2026, MEL-1477, E1): o que abre embaixo de uma pasta, com a régua de abrir a pasta.
describe("filhosDaPasta", () => {
  const linha = (i: number) => ({
    id: `f${i}`,
    name: `f-${i}.pdf`,
    sizeBytes: 1,
    mimeType: "application/pdf",
    createdAt: new Date("2026-12-18T12:00:00Z"),
    modifiedAt: null,
    expiresAt: null,
    folderId: "guias",
    uploadedByPortalUserId: null,
    uploadedByUser: null,
    uploadedByPortal: null,
  });

  beforeEach(() => {
    estado.pastas.push(pasta("so-do-dp", "guias", { setores: ["dp"] }), pasta("apagada", "guias", { deletedAt: new Date() }));
    banco.total = 120;
    banco.count.mockReset().mockImplementation(async () => banco.total);
    banco.findMany.mockReset().mockImplementation(async ({ skip, take }: { skip: number; take: number }) =>
      Array.from({ length: Math.max(0, Math.min(take, banco.total - skip)) }, (_, i) => linha(skip + i))
    );
    banco.acessos.mockReset().mockImplementation(async () => []);
  });

  it("traz as subpastas que a pessoa vê e os 50 primeiros arquivos, na ordem pedida", async () => {
    estado.pasta = pasta("guias", null, { sharedWithPortal: true });
    const { filhosDaPasta } = await import("./servidor");
    const doFiscal = await filhosDaPasta(ctx("SECTOR_USER", ["fiscal"]), "guias", { por: "data", sentido: "desc" });
    expect(doFiscal?.subpastas.map((p) => p.id)).toEqual(["2026"]);
    expect(doFiscal).toMatchObject({ pastaId: "guias", total: 120, desde: 0, podeMexer: true, clienteVe: true });
    expect(doFiscal?.arquivos).toHaveLength(50);
    expect(banco.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 50, orderBy: [{ modifiedAt: "desc" }, { name: "asc" }, { id: "asc" }] });

    const doDp = await filhosDaPasta(ctx("SECTOR_USER", ["dp"]), "guias", null);
    expect(doDp?.subpastas.map((p) => p.id).sort()).toEqual(["2026", "so-do-dp"]);
  });

  it("o “Mostrar mais” traz só os arquivos seguintes, sem as pastas", async () => {
    estado.pasta = pasta("guias", null, { sharedWithPortal: true });
    const { filhosDaPasta } = await import("./servidor");
    const mais = await filhosDaPasta(ctx("ADMIN"), "guias", null, 100);
    expect(mais?.subpastas).toEqual([]);
    expect(mais?.arquivos.map((a) => a.id)).toEqual(Array.from({ length: 20 }, (_, i) => `f${100 + i}`));
  });

  it("pasta de outro setor, na lixeira ou que não existe: nada", async () => {
    const { filhosDaPasta } = await import("./servidor");
    estado.pasta = pasta("dp", null, { setores: ["dp"] });
    expect(await filhosDaPasta(ctx("SECTOR_USER", ["fiscal"]), "dp", null)).toBeNull();
    estado.pasta = pasta("velha", null);
    expect(await filhosDaPasta(ctx("ADMIN"), "velha", null)).toBeNull();
    estado.pasta = null;
    expect(await filhosDaPasta(ctx("ADMIN"), "nada", null)).toBeNull();
    // Quem só lê vê o que está dentro, mas não mexe.
    estado.pasta = pasta("fiscal", null);
    expect(await filhosDaPasta(ctx("READONLY"), "fiscal", null)).toMatchObject({ podeMexer: false, clienteVe: false });
  });
});

describe("gravarSetoresDaPasta (MIG-1120, passo B)", () => {
  const tx = () => {
    const chamadas: string[] = [];
    return {
      chamadas,
      driveFolderSector: {
        deleteMany: vi.fn(async (a: unknown) => { chamadas.push("deleteMany"); return { count: 1, a }; }),
        createMany: vi.fn(async (a: unknown) => { chamadas.push("createMany"); return { count: 1, a }; }),
      },
    };
  };

  it("troca a lista inteira: apaga a de antes e grava a nova, com o tenant", async () => {
    const t = tx();
    await gravarSetoresDaPasta(t as never, "t", "pasta-1", ["controladoria", "societario"]);
    expect(t.chamadas).toEqual(["deleteMany", "createMany"]);
    expect(t.driveFolderSector.deleteMany).toHaveBeenCalledWith({ where: { folderId: "pasta-1" } });
    expect(t.driveFolderSector.createMany).toHaveBeenCalledWith({
      data: [
        { folderId: "pasta-1", tenantId: "t", sectorCode: "controladoria" },
        { folderId: "pasta-1", tenantId: "t", sectorCode: "societario" },
      ],
      skipDuplicates: true,
    });
  });

  it("lista vazia abre a pasta: só apaga", async () => {
    const t = tx();
    await gravarSetoresDaPasta(t as never, "t", "pasta-1", []);
    expect(t.chamadas).toEqual(["deleteMany"]);
  });
});
