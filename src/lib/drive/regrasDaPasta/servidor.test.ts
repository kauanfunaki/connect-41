import { beforeEach, describe, expect, it, vi } from "vitest";

// A fila das regras da pasta com o banco simulado: o envio põe na fila só o que
// a regra da pasta (ou de cima) pega, a passada reserva antes de rodar, o
// "Tentar de novo" só vale para o que pediu atenção, e nada é apagado.

const m = vi.hoisted(() => ({
  regras: [] as { id: string; folderId: string; incluirSubpastas: boolean; tipo: string }[],
  pastas: new Map<string, { id: string; parentId: string | null; companyId: string | null; deletedAt: Date | null }>(),
  createMany: vi.fn(),
  runFindMany: vi.fn(),
  runFindFirst: vi.fn(),
  runUpdateMany: vi.fn(),
  runUpdate: vi.fn(),
  fileDelete: vi.fn(),
  fileDeleteMany: vi.fn(),
  ruleFindFirst: vi.fn(),
  fileFindFirst: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFolderRule: { findMany: async () => m.regras, findFirst: m.ruleFindFirst },
    driveFolder: { findFirst: async ({ where }: { where: { id: string } }) => m.pastas.get(where.id) ?? null },
    driveRuleRun: { createMany: m.createMany, findMany: m.runFindMany, findFirst: m.runFindFirst, updateMany: m.runUpdateMany, update: m.runUpdate },
    driveFile: { findFirst: m.fileFindFirst, delete: m.fileDelete, deleteMany: m.fileDeleteMany },
  }),
}));

const { enfileirarRegraDoArquivo, rodarRegrasDosArquivos, voltarParaAFila } = await import("./servidor");

const envio = { tenantId: "t1", fileId: "f1", nome: "nota.pdf", mime: "application/pdf", origem: "tela" as const, loteId: "1b4e28ba-2fa1-11d2-883f-0016d3cca427" };

beforeEach(() => {
  m.regras = [];
  m.pastas = new Map([
    ["raiz", { id: "raiz", parentId: null, companyId: "emp", deletedAt: null }],
    ["notas", { id: "notas", parentId: "raiz", companyId: "emp", deletedAt: null }],
    ["sub", { id: "sub", parentId: "notas", companyId: "emp", deletedAt: null }],
  ]);
  for (const f of [m.createMany, m.runFindMany, m.runFindFirst, m.runUpdateMany, m.runUpdate, m.fileDelete, m.fileDeleteMany, m.ruleFindFirst, m.fileFindFirst]) f.mockReset();
  m.createMany.mockResolvedValue({ count: 1 });
  m.runUpdateMany.mockResolvedValue({ count: 1 });
  m.runUpdate.mockResolvedValue({});
});

describe("enfileirarRegraDoArquivo", () => {
  it("sem regra no escritório, nada entra na fila", async () => {
    await enfileirarRegraDoArquivo({ ...envio, folderId: "sub" });
    expect(m.createMany).not.toHaveBeenCalled();
  });

  it("o PDF que chega numa subpasta entra na regra de cima que vale para as subpastas, com o lote e o escopo da empresa", async () => {
    m.regras = [{ id: "r1", folderId: "notas", incluirSubpastas: true, tipo: "nfs" }];
    await enfileirarRegraDoArquivo({ ...envio, folderId: "sub" });
    const { data, skipDuplicates } = m.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data).toMatchObject({ tenantId: "t1", ruleId: "r1", fileId: "f1", loteId: envio.loteId, origem: "tela", escopo: "c:emp", nomeAntes: "nota.pdf", pastaAntesId: "sub" });
  });

  it("o que não é PDF fica de fora da regra das notas", async () => {
    m.regras = [{ id: "r1", folderId: "notas", incluirSubpastas: true, tipo: "nfs" }];
    await enfileirarRegraDoArquivo({ ...envio, folderId: "notas", nome: "planilha.xlsx", mime: "application/vnd.ms-excel" });
    expect(m.createMany).not.toHaveBeenCalled();
  });

  it("falha do banco não derruba o envio", async () => {
    m.regras = [{ id: "r1", folderId: "notas", incluirSubpastas: true, tipo: "nfs" }];
    m.createMany.mockRejectedValue(new Error("banco fora"));
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(enfileirarRegraDoArquivo({ ...envio, folderId: "notas" })).resolves.toBeUndefined();
    erro.mockRestore();
  });
});

describe("rodarRegrasDosArquivos", () => {
  it("reserva cada execução antes de rodar e pula a que outra passada já pegou", async () => {
    m.runFindMany.mockResolvedValue([
      { id: "x1", tenantId: "t1", ruleId: "r1", fileId: "f1", escopo: "c:emp", tentativas: 0, createdAt: new Date() },
      { id: "x2", tenantId: "t1", ruleId: "r1", fileId: "f2", escopo: "c:emp", tentativas: 0, createdAt: new Date() },
    ]);
    // A primeira chamada devolve as largadas; depois, x1 é reservada e x2 já foi pega.
    m.runUpdateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    // A regra foi desligada: a execução vira "Ignorado", sem ler o arquivo.
    m.ruleFindFirst.mockResolvedValue({ id: "r1", tenantId: "t1", folderId: "notas", tipo: "nfs", padrao: "nfs-cidade-valor", moverParaPrestador: true, ativa: false });
    m.fileFindFirst.mockResolvedValue({ id: "f1", name: "nota.pdf", storageKey: "t1/a.pdf", folderId: "notas", createdAt: new Date(), deletedAt: null });
    expect(await rodarRegrasDosArquivos()).toEqual({ rodadas: 1 });
    expect(m.runUpdate).toHaveBeenCalledTimes(1);
    expect(m.runUpdate.mock.calls[0][0]).toMatchObject({ where: { id: "x1" }, data: { situacao: "IGNORADO" } });
    expect(m.fileDelete).not.toHaveBeenCalled();
    expect(m.fileDeleteMany).not.toHaveBeenCalled();
  });
});

describe("voltarParaAFila", () => {
  it("só o que precisou de revisão ou ficou duplicado volta, como “Tentado de novo”", async () => {
    m.runFindFirst.mockResolvedValueOnce({ id: "x1", fileId: "f1", situacao: "REVISAO" });
    expect(await voltarParaAFila("t1", "x1")).toEqual({ fileId: "f1" });
    expect(m.runUpdateMany.mock.calls[0][0]).toMatchObject({ where: { id: "x1", situacao: "REVISAO" }, data: { situacao: "PENDENTE", origem: "manual", tentativas: 0 } });

    m.runFindFirst.mockResolvedValueOnce({ id: "x2", fileId: "f2", situacao: "FEITO" });
    expect(await voltarParaAFila("t1", "x2")).toBeNull();
    m.runFindFirst.mockResolvedValueOnce(null);
    expect(await voltarParaAFila("t1", "outro-escritorio")).toBeNull();
  });
});
