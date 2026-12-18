import { beforeEach, describe, expect, test, vi } from "vitest";
import type { PastaDoDrive } from "@/lib/drive/regras";
import type { AuthContext } from "@/lib/auth/context";

// Extrato tirado dos Arquivos (18/12/2026, FUN-1462) sobre arquivos e pastas em memória: a régua dos
// Arquivos (setor, lixeira, outra empresa), o critério do extrato do cliente, o "já importado" e a
// importação pelo mesmo caminho do envio manual.

type Arquivo = {
  id: string;
  tenantId: string;
  folderId: string;
  name: string;
  storageKey: string;
  sizeBytes: number;
  createdAt: Date;
  deletedAt: Date | null;
  uploadedByPortalUserId: string | null;
};

const m = vi.hoisted(() => ({
  arquivos: [] as unknown[],
  pastas: [] as unknown[],
  importados: [] as { empresaId: string; driveFileId: string }[],
  arquivosLigado: true,
  importar: vi.fn(),
  lerAnexo: vi.fn(),
}));

const AGORA = new Date("2026-12-18T12:00:00Z");
const EMPRESA = "core-1";
const COMPANY = "emp";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => m.arquivosLigado }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFile: {
      findMany: async ({ where }: { where: { tenantId: string; uploadedByPortalUserId?: object; createdAt?: { gte: Date }; folder: { companyId: string } } }) => {
        const pastas = m.pastas as PastaDoDrive[];
        return (m.arquivos as Arquivo[]).filter(
          (a) =>
            a.tenantId === where.tenantId &&
            a.deletedAt === null &&
            pastas.find((p) => p.id === a.folderId)?.companyId === where.folder.companyId &&
            (!where.uploadedByPortalUserId || a.uploadedByPortalUserId !== null) &&
            (!where.createdAt || a.createdAt >= where.createdAt.gte),
        );
      },
      findFirst: async ({ where }: { where: { id: string } }) => (m.arquivos as Arquivo[]).find((a) => a.id === where.id) ?? null,
    },
    coreImportacao: {
      findMany: async ({ where }: { where: { empresaId: string; driveFileId: { in: string[] } } }) =>
        m.importados.filter((i) => i.empresaId === where.empresaId && where.driveFileId.in.includes(i.driveFileId)).map((i) => ({ driveFileId: i.driveFileId })),
    },
  }),
}));
vi.mock("./base", async (original) => ({
  ...(await original<typeof import("./base")>()),
  empresaDoTenant: async (tenantId: string, id: string) => (tenantId === "t" && id === EMPRESA ? { id, tenantId, companyId: COMPANY, cnpj: "", razaoSocial: "" } : null),
}));
vi.mock("./importacao", () => ({ MB_POR_EXTRATO: 10, importarExtrato: m.importar }));
vi.mock("@/lib/drive/servidor", async () => {
  const { caminhoDaPasta, equipeAlcancaCaminho, mapaDePastas } = await import("@/lib/drive/regras");
  return {
    armazenamentoDoDrive: { lerAnexo: m.lerAnexo },
    pastasDoEscopo: async (_t: string, companyId: string) => (m.pastas as PastaDoDrive[]).filter((p) => p.companyId === companyId),
    // A régua do download dos Arquivos: o caminho existe, fora da lixeira, com setor ao alcance.
    arquivoParaAEquipe: async (ctx: AuthContext, id: string) => {
      const a = (m.arquivos as Arquivo[]).find((x) => x.id === id && x.tenantId === ctx.tenantId && x.deletedAt === null);
      if (!a) return null;
      const mapa = mapaDePastas(m.pastas as PastaDoDrive[]);
      const caminho = caminhoDaPasta(a.folderId, mapa);
      return caminho && equipeAlcancaCaminho(ctx, caminho) ? { arquivo: a, pasta: caminho.at(-1)!, caminho, pastas: m.pastas, mapa } : null;
    },
  };
});

const { extratosDoClienteParaImportar, extratosNosArquivos, importarDosArquivos, lerExtratoDosArquivos, ARQUIVO_NAO_ENCONTRADO, ARQUIVOS_DESLIGADOS } = await import("./extratoDosArquivos");

const ctx = (extra: Partial<AuthContext> = {}) =>
  ({ tenantId: "t", userId: "u", homeTenantId: "t", role: "SECTOR_USER", sectors: ["contabil"], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null, ...extra }) as AuthContext;

const pasta = (id: string, extra: Partial<PastaDoDrive> = {}) =>
  ({ id, name: id, parentId: null, companyId: COMPANY, setores: [], systemKey: null, sharedWithPortal: false, deletedAt: null, ...extra }) as PastaDoDrive;

const arquivo = (id: string, name: string, extra: Partial<Arquivo> = {}): Arquivo => ({
  id, tenantId: "t", folderId: "contabil", name, storageKey: `k-${id}`, sizeBytes: 1000, createdAt: new Date("2026-12-10T00:00:00Z"), deletedAt: null, uploadedByPortalUserId: null, ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.arquivosLigado = true;
  m.importados = [];
  m.pastas = [
    pasta("contabil", { name: "Contábil", setores: ["contabil"] }),
    pasta("extratos", { name: "Extratos 2026", parentId: "contabil" }),
    pasta("enviados", { name: "Enviados pelo cliente", systemKey: "enviados" }),
    pasta("dp", { name: "DP", setores: ["dp"] }),
    pasta("lixo", { name: "Velha", deletedAt: new Date() }),
    pasta("outra", { name: "Outra", companyId: "emp2" }),
  ];
  m.arquivos = [
    arquivo("ofx", "itau.ofx", { folderId: "extratos" }),
    arquivo("pdf", "bradesco.pdf", { folderId: "extratos" }),
    arquivo("doc", "contrato.docx", { folderId: "contabil" }),
    arquivo("folha", "extrato folha.pdf", { folderId: "dp" }),
    arquivo("velho", "antigo.ofx", { folderId: "lixo" }),
    arquivo("alheio", "dela.ofx", { folderId: "outra" }),
    arquivo("cli-ofx", "123.ofx", { folderId: "enviados", uploadedByPortalUserId: "p1" }),
    arquivo("cli-pdf", "Extrato Março.pdf", { folderId: "enviados", uploadedByPortalUserId: "p1" }),
    arquivo("cli-nota", "nota 55.pdf", { folderId: "enviados", uploadedByPortalUserId: "p1" }),
    arquivo("cli-antigo", "extrato julho.pdf", { folderId: "enviados", uploadedByPortalUserId: "p1", createdAt: new Date("2026-07-01T00:00:00Z") }),
  ];
  m.lerAnexo.mockResolvedValue(Buffer.from("OFXHEADER:100"));
  m.importar.mockResolvedValue({ ok: true, valor: { importacaoId: "lote", importadas: 3 } });
});

describe("lista do Importar dos Arquivos", () => {
  test("só extratos que a pessoa alcança na empresa: fora o .docx, a pasta de outro setor, a lixeira e outra empresa", async () => {
    const r = await extratosNosArquivos(ctx(), EMPRESA, null);
    expect(r.ok && r.valor.itens.map((i) => i.id).sort()).toEqual(["cli-antigo", "cli-nota", "cli-ofx", "cli-pdf", "ofx", "pdf"]);
    const ofx = r.ok ? r.valor.itens.find((i) => i.id === "ofx") : null;
    expect(ofx).toMatchObject({ pasta: "Contábil › Extratos 2026", peloCliente: false, jaImportado: false });
  });

  test("quem é do DP vê a pasta do DP e não a do Contábil", async () => {
    const r = await extratosNosArquivos(ctx({ sectors: ["dp"] }), EMPRESA, null);
    const ids = r.ok ? r.valor.itens.map((i) => i.id) : [];
    expect(ids).toContain("folha");
    expect(ids).not.toContain("ofx");
  });

  test("marca o já importado", async () => {
    m.importados = [{ empresaId: EMPRESA, driveFileId: "pdf" }];
    const r = await extratosNosArquivos(ctx(), EMPRESA, null);
    expect(r.ok && r.valor.itens.find((i) => i.id === "pdf")?.jaImportado).toBe(true);
  });

  test("Arquivos desligado ou empresa de outro escritório recusa", async () => {
    m.arquivosLigado = false;
    expect(await extratosNosArquivos(ctx(), EMPRESA, null)).toEqual({ ok: false, erro: ARQUIVOS_DESLIGADOS });
    m.arquivosLigado = true;
    expect((await extratosNosArquivos(ctx({ tenantId: "t2" }), EMPRESA, null)).ok).toBe(false);
  });
});

describe("enviados pelo cliente para importar", () => {
  test("OFX e PDF com 'extrato' no nome, dentro da janela e ainda não importados", async () => {
    const r = await extratosDoClienteParaImportar(ctx(), EMPRESA, AGORA);
    expect(r.itens.map((i) => i.id).sort()).toEqual(["cli-ofx", "cli-pdf"]);
    expect(r.itens.every((i) => i.peloCliente)).toBe(true);
  });

  test("o já importado sai da lista", async () => {
    m.importados = [{ empresaId: EMPRESA, driveFileId: "cli-ofx" }];
    const r = await extratosDoClienteParaImportar(ctx(), EMPRESA, AGORA);
    expect(r).toMatchObject({ total: 1, itens: [{ id: "cli-pdf" }] });
  });

  test("com Arquivos desligado a lista fica vazia, sem erro", async () => {
    m.arquivosLigado = false;
    expect(await extratosDoClienteParaImportar(ctx(), EMPRESA, AGORA)).toEqual({ itens: [], total: 0 });
  });
});

describe("leitura e importação", () => {
  test("lê o arquivo do armazenamento dos Arquivos e manda pela importação do envio manual, com a origem", async () => {
    const r = await importarDosArquivos(ctx(), EMPRESA, "ag", "ofx", false);
    expect(m.lerAnexo).toHaveBeenCalledWith("k-ofx");
    expect(m.importar).toHaveBeenCalledWith("t", "u", EMPRESA, "ag", "itau.ofx", expect.any(Uint8Array), false, { driveFileId: "ofx" });
    expect(r).toMatchObject({ ok: true, nome: "itau.ofx" });
  });

  test("a recusa da importação volta com o nome do arquivo (o já importado inclusive)", async () => {
    m.importar.mockResolvedValue({ ok: false, erro: "Este arquivo já foi importado em…", jaImportado: true });
    expect(await importarDosArquivos(ctx(), EMPRESA, "ag", "ofx", false)).toEqual({ ok: false, nome: "itau.ofx", erro: "Este arquivo já foi importado em…", jaImportado: true });
  });

  test("pasta de outro setor, lixeira e outra empresa: não encontrado, e nada é lido", async () => {
    for (const id of ["folha", "velho", "alheio", "nao-existe"]) {
      expect(await lerExtratoDosArquivos(ctx(), EMPRESA, id)).toEqual({ ok: false, erro: ARQUIVO_NAO_ENCONTRADO });
    }
    expect(m.lerAnexo).not.toHaveBeenCalled();
    expect(m.importar).not.toHaveBeenCalled();
  });

  test("arquivo de outro escritório não abre nem pelo id", async () => {
    expect((await lerExtratoDosArquivos(ctx({ tenantId: "t2" }), EMPRESA, "ofx")).ok).toBe(false);
  });

  test("extensão que não é de extrato e arquivo grande demais recusam antes de ler", async () => {
    expect(await lerExtratoDosArquivos(ctx(), EMPRESA, "doc")).toMatchObject({ ok: false });
    (m.arquivos as Arquivo[]).find((a) => a.id === "pdf")!.sizeBytes = 11 * 1024 * 1024;
    expect(await lerExtratoDosArquivos(ctx(), EMPRESA, "pdf")).toMatchObject({ ok: false, erro: "bradesco.pdf: o arquivo passa de 10 MB." });
    expect(m.lerAnexo).not.toHaveBeenCalled();
  });

  test("arquivo que sumiu do armazenamento", async () => {
    m.lerAnexo.mockResolvedValue(null);
    expect(await lerExtratoDosArquivos(ctx(), EMPRESA, "ofx")).toMatchObject({ ok: false, erro: "itau.ofx: não deu para ler o arquivo nos Arquivos." });
  });
});
