import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";

// O que chega do robô da pasta de rede (21/10/2026): empresa do CNPJ e no
// piloto, pasta do modelo no primeiro nível, o mesmo arquivo uma vez só, e
// cada recusa no Ops Center.

const m = vi.hoisted(() => ({
  db: {
    company: { findFirst: vi.fn(), findMany: vi.fn() },
    honorarioVinculoPasta: { findMany: vi.fn() },
    driveFolderSector: { createMany: vi.fn() },
    driveNetworkFile: { findUnique: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
    driveFolder: { create: vi.fn() },
    // A subpasta nova nasce com a de cima travada: o FOR UPDATE e as filhas lidas pela trava.
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  moduloLigado: true,
  setoresAtivos: [] as string[],
  pastas: [] as unknown[],
  guardarArquivo: vi.fn(),
  receberEvento: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => m.moduloLigado }));
vi.mock("@/lib/sectors", () => ({ getActiveSectors: async () => m.setoresAtivos.map((code) => ({ code })) }));
vi.mock("@/lib/ops/servidor", async () => {
  class ErroOps extends Error {
    constructor(message: string, public status = 400) {
      super(message);
    }
  }
  return { ErroOps, receberEvento: m.receberEvento };
});
vi.mock("./servidor", () => ({
  garantirPastasDaEmpresa: vi.fn(async () => []),
  pastasDoEscopo: async () => m.pastas.map((p) => ({ ...(p as object) })),
  guardarArquivo: m.guardarArquivo,
}));

const { empresasDaCarga, esquecerAsEmpresasDaRede, limiteDaRede, receberDaPastaDeRede } = await import("./pastaDeRedeServidor");

const w = { tenantId: "t", slug: "pasta-de-rede", tokenHash: "h", compartilhado: true };
const conteudo = new TextEncoder().encode("%PDF-1.4 nota");
const hash = createHash("sha256").update(conteudo).digest("hex");
const envio = (extra: Partial<{ cnpj: string; empresaId: string; escopo: string; setores: string; caminho: string; sha256: string }> = {}) => ({
  cnpj: "12.345.678/0001-90",
  caminho: "Fiscal\\2026\\nota.pdf",
  sha256: hash,
  arquivo: new File([conteudo], "nota.pdf"),
  ...extra,
});
const pasta = (id: string, name: string, parentId: string | null, extra: Record<string, unknown> = {}) => ({
  id, name, parentId, companyId: "emp", setores: [], systemKey: null, sharedWithPortal: false, deletedAt: null, ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  esquecerAsEmpresasDaRede();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.moduloLigado = true;
  m.setoresAtivos = ["controladoria", "contabil", "comercial", "societario"];
  m.pastas = [
    pasta("fiscal", "Fiscal", null, { systemKey: "modelo:1" }),
    pasta("dp", "Departamento Pessoal", null, { systemKey: "modelo:2", setores: ["dp"] }),
    pasta("enviados", "Enviados pelo cliente", null, { systemKey: "enviados" }),
    pasta("societario", "Societário", null, { systemKey: "modelo:3" }),
    pasta("solta", "Minha pasta", null),
  ];
  m.db.company.findFirst.mockResolvedValue({ id: "emp", name: "Padaria", displayName: null, pastaDeRedeNoDrive: true });
  m.db.driveNetworkFile.findUnique.mockResolvedValue(null);
  m.db.driveNetworkFile.createMany.mockResolvedValue({ count: 1 });
  m.db.driveNetworkFile.updateMany.mockResolvedValue({ count: 1 });
  m.db.driveNetworkFile.delete.mockResolvedValue({});
  m.db.driveFolder.create.mockImplementation(async ({ data }: { data: { name: string } }) => ({ id: `nova-${data.name}`, name: data.name }));
  m.db.$queryRaw.mockResolvedValue([]);
  m.db.$transaction.mockImplementation(async (passo: (tx: typeof m.db) => unknown) => passo(m.db));
  m.guardarArquivo.mockResolvedValue({ ok: true, arquivoId: "arq-1", nome: "nota.pdf" });
  m.receberEvento.mockResolvedValue({ id: 1, duplicate: false });
});

describe("entrada", () => {
  it("guarda na pasta do modelo, criando as subpastas, e avisa o Ops Center", async () => {
    expect(await receberDaPastaDeRede(w, envio())).toEqual({ ok: true, arquivoId: "arq-1", duplicado: false });
    expect(m.db.company.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t", cnpj: { in: ["12345678000190", "12.345.678/0001-90"] } } }));
    expect(m.db.driveFolder.create).toHaveBeenCalledWith({ data: { tenantId: "t", companyId: "emp", parentId: "fiscal", name: "2026" }, select: { id: true, name: true } });
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "t", folderId: "nova-2026" }));
    const reserva = m.db.driveNetworkFile.createMany.mock.calls[0][0].data[0];
    expect(reserva).toMatchObject({ relativePath: "Fiscal/2026/nota.pdf", sha256: hash, watcherSlug: "pasta-de-rede" });
    expect(m.db.driveNetworkFile.updateMany).toHaveBeenCalledWith({ where: { id: reserva.id }, data: { driveFileId: "arq-1" } });
    expect(m.receberEvento).toHaveBeenCalledWith(w, expect.objectContaining({ status: "SUCCESS", filename: "Fiscal/2026/nota.pdf", client: "Padaria" }));
  });

  it("acha a pasta do modelo e a subpasta sem acento nem caixa", async () => {
    m.pastas.push(pasta("p2026", "2026", "dp"));
    await receberDaPastaDeRede(w, envio({ caminho: "departamento pessoal/2026/nota.pdf" }));
    expect(m.db.driveFolder.create).not.toHaveBeenCalled();
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "p2026" }));
  });

  it("subpasta criada por outro envio enquanto este esperava a trava: usa a dele, sem criar outra", async () => {
    // O FOR UPDATE na pasta de cima, depois as filhas lidas pela trava: a outra já está lá.
    m.db.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "da-outra", name: "2026" }]);
    await receberDaPastaDeRede(w, envio());
    expect(m.db.driveFolder.create).not.toHaveBeenCalled();
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "da-outra" }));
  });

  it("o segundo arquivo da mesma empresa não relê a empresa nem as pastas", async () => {
    await receberDaPastaDeRede(w, envio());
    await receberDaPastaDeRede(w, envio({ caminho: "Fiscal/2026/outra.pdf" }));
    expect(m.db.company.findFirst).toHaveBeenCalledTimes(1);
    // A subpasta criada no primeiro entrou na lista guardada: o segundo não trava nem cria.
    expect(m.db.driveFolder.create).toHaveBeenCalledTimes(1);
    expect(m.guardarArquivo).toHaveBeenLastCalledWith(expect.objectContaining({ folderId: "nova-2026" }));
  });

  it("o mesmo arquivo de novo não cria outro", async () => {
    m.db.driveNetworkFile.findUnique.mockResolvedValue({ driveFileId: "arq-0" });
    expect(await receberDaPastaDeRede(w, envio())).toEqual({ ok: true, arquivoId: "arq-0", duplicado: true });
    expect(m.guardarArquivo).not.toHaveBeenCalled();
  });

  it("dois envios ao mesmo tempo: o segundo vê o primeiro pronto", async () => {
    m.db.driveNetworkFile.createMany.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" }));
    m.db.driveNetworkFile.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ driveFileId: "arq-0", createdAt: new Date() });
    expect(await receberDaPastaDeRede(w, envio())).toEqual({ ok: true, arquivoId: "arq-0", duplicado: true });
    expect(m.guardarArquivo).not.toHaveBeenCalled();
  });

  it("envio em curso responde 409 para o robô tentar depois", async () => {
    m.db.driveNetworkFile.createMany.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" }));
    m.db.driveNetworkFile.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ id: "r", driveFileId: null, createdAt: new Date() });
    await expect(receberDaPastaDeRede(w, envio())).rejects.toMatchObject({ status: 409 });
  });
});

describe("recusas", () => {
  it("empresa fora do piloto: 403 e aviso no Ops Center", async () => {
    m.db.company.findFirst.mockResolvedValue({ id: "emp", name: "Padaria", displayName: null, pastaDeRedeNoDrive: false });
    await expect(receberDaPastaDeRede(w, envio())).rejects.toMatchObject({ status: 403 });
    expect(m.receberEvento).toHaveBeenCalledWith(w, expect.objectContaining({ status: "WARNING", errorMessage: expect.stringContaining("piloto") }));
    expect(m.guardarArquivo).not.toHaveBeenCalled();
  });

  it("pasta fora do modelo (inclusive a de enviados e a criada à mão): 422 com as do modelo", async () => {
    for (const caminho of ["RH/nota.pdf", "Enviados pelo cliente/nota.pdf", "Minha pasta/nota.pdf"]) {
      await expect(receberDaPastaDeRede(w, envio({ caminho }))).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Departamento Pessoal, Fiscal, Societário") });
    }
    expect(m.guardarArquivo).not.toHaveBeenCalled();
  });

  it("CNPJ de fora do escritório: 404", async () => {
    m.db.company.findFirst.mockResolvedValue(null);
    await expect(receberDaPastaDeRede(w, envio())).rejects.toMatchObject({ status: 404 });
    expect(m.receberEvento).not.toHaveBeenCalled();
  });

  it("conteúdo diferente do hash: 400, sem gravar", async () => {
    await expect(receberDaPastaDeRede(w, envio({ sha256: "0".repeat(64) }))).rejects.toMatchObject({ status: 400 });
    expect(m.db.driveNetworkFile.createMany).not.toHaveBeenCalled();
  });

  it("tipo recusado pelos Arquivos: solta a reserva e avisa", async () => {
    m.guardarArquivo.mockResolvedValue({ ok: false, erro: "nota.exe: tipo não aceito." });
    await expect(receberDaPastaDeRede(w, envio())).rejects.toMatchObject({ status: 422, message: "nota.exe: tipo não aceito." });
    expect(m.db.driveNetworkFile.delete).toHaveBeenCalledWith({ where: { id: m.db.driveNetworkFile.createMany.mock.calls[0][0].data[0].id } });
    expect(m.receberEvento).toHaveBeenCalledWith(w, expect.objectContaining({ status: "WARNING" }));
  });

  it("Arquivos desligados no escritório: 403", async () => {
    m.moduloLigado = false;
    await expect(receberDaPastaDeRede(w, envio())).rejects.toMatchObject({ status: 403 });
    expect(m.db.company.findFirst).not.toHaveBeenCalled();
  });
});

describe("carga v2 (MIG-1120, passo E)", () => {
  const ID = "00000000-0000-0000-0000-0000000000aa";

  it("a empresa vem do id que o vínculo de nome devolveu, não do CNPJ", async () => {
    await receberDaPastaDeRede(w, envio({ cnpj: "", empresaId: ID }));
    expect(m.db.company.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t", id: ID } }));
    expect(m.guardarArquivo).toHaveBeenCalled();
  });

  it("id de empresa malformado não vira consulta: cai no CNPJ, e sem CNPJ é recusado", async () => {
    await expect(receberDaPastaDeRede(w, envio({ cnpj: "", empresaId: "x' OR 1=1" }))).rejects.toMatchObject({ status: 400 });
    expect(m.db.company.findFirst).not.toHaveBeenCalled();
  });

  it("nome com senha: o arquivo entra com o nome limpo e o original vira nota; o nome com senha não aparece em mais lugar nenhum", async () => {
    const original = "extrato senha 4321.pdf";
    await receberDaPastaDeRede(w, envio({ caminho: `Fiscal/2026/${original}` }));
    const gravado = m.guardarArquivo.mock.calls[0][0];
    expect(gravado.notaSigilosa).toBe(original);
    expect(gravado.arquivo.name).not.toContain("4321");
    expect(gravado.arquivo.name).toMatch(/\.pdf$/);
    const reserva = m.db.driveNetworkFile.createMany.mock.calls[0][0].data[0];
    expect(reserva.relativePath).not.toContain("4321");
    expect(JSON.stringify(m.receberEvento.mock.calls)).not.toContain("4321");
  });

  it("nome sem senha não leva nota", async () => {
    await receberDaPastaDeRede(w, envio());
    expect(m.guardarArquivo.mock.calls[0][0].notaSigilosa).toBeNull();
  });

  it("Societário › Documentos dos sócios nasce fechada ao Societário; a subpasta de dentro herda", async () => {
    await receberDaPastaDeRede(w, envio({ caminho: "Societário/Documentos dos sócios/Fulano/rg.pdf" }));
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledTimes(1);
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledWith({ data: [{ folderId: "nova-Documentos dos sócios", tenantId: "t", sectorCode: "societario" }] });
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "nova-Fulano" }));
  });

  it("subpasta comum não leva setor", async () => {
    await receberDaPastaDeRede(w, envio({ caminho: "Societário/Junta/contrato.pdf" }));
    expect(m.db.driveFolderSector.createMany).not.toHaveBeenCalled();
  });

  it("a raiz BPO (DOCS BLD) é criada fora do modelo, fechada ao BPO", async () => {
    await receberDaPastaDeRede(w, envio({ caminho: "BPO/01 FECHAMENTOS/fechamento.pdf" }));
    expect(m.db.driveFolder.create).toHaveBeenCalledWith({ data: { tenantId: "t", companyId: "emp", parentId: null, name: "BPO" }, select: { id: true, name: true } });
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledWith({ data: [{ folderId: "nova-BPO", tenantId: "t", sectorCode: "bpo" }] });
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "nova-01 FECHAMENTOS" }));
  });

  it("a raiz BPO que já existe é usada, sem criar outra", async () => {
    m.db.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "bpo-ja", name: "BPO" }]);
    await receberDaPastaDeRede(w, envio({ caminho: "BPO/fechamento.pdf" }));
    expect(m.db.driveFolder.create).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ name: "BPO" }) }));
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "bpo-ja" }));
  });
});

describe("empresasDaCarga", () => {
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");

  it("casa pelo vínculo de nome (só auto e confirmado) e pelo CNPJ do nome", async () => {
    m.db.honorarioVinculoPasta.findMany.mockResolvedValue([{ nomePastaHash: hash("PADARIA EXEMPLO"), companyId: "e1" }]);
    m.db.company.findMany
      .mockResolvedValueOnce([{ id: "e2", cnpj: "12.345.678/0001-90" }])
      .mockResolvedValueOnce([
        { id: "e1", name: "Padaria", displayName: null, pastaDeRedeNoDrive: true },
        { id: "e2", name: "Oficina", displayName: null, pastaDeRedeNoDrive: false },
      ]);
    const r = await empresasDaCarga(w, ["PADARIA EXEMPLO", "12345678000190 - OFICINA", "SEM VINCULO"]);
    expect(m.db.honorarioVinculoPasta.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "t", tipo: { in: ["auto", "confirmado"] }, companyId: { not: null } }) })
    );
    expect(r.empresas).toEqual([
      { pasta: "PADARIA EXEMPLO", empresaId: "e1", empresa: "Padaria", ligada: true, como: "vinculo" },
      { pasta: "12345678000190 - OFICINA", empresaId: "e2", empresa: "Oficina", ligada: false, como: "cnpj" },
      { pasta: "SEM VINCULO", empresaId: null, empresa: null, ligada: false, como: null },
    ]);
  });

  it("recusa lista vazia, grande demais e Arquivos desligados", async () => {
    await expect(empresasDaCarga(w, [])).rejects.toMatchObject({ status: 400 });
    await expect(empresasDaCarga(w, Array(1001).fill("x"))).rejects.toMatchObject({ status: 400 });
    m.moduloLigado = false;
    await expect(empresasDaCarga(w, ["x"])).rejects.toMatchObject({ status: 403 });
  });
});

describe("pastas do escritório (MIG-1120, passo E)", () => {
  const doEscritorio = (extra: Partial<{ setores: string; caminho: string; sha256: string; escopo: string }> = {}) =>
    envio({ cnpj: "", escopo: "escritorio", caminho: "000_PLANILHAS DE CONTROLES/2026/controle.pdf", ...extra });
  const interna = (id: string, name: string, parentId: string | null, extra: Record<string, unknown> = {}) => pasta(id, name, parentId, { companyId: null, ...extra });

  beforeEach(() => {
    m.pastas = [interna("manuais", "Manuais", null)];
  });

  it("cria a raiz sem empresa, com a Controladoria e os setores mandados; a subpasta herda", async () => {
    expect(await receberDaPastaDeRede(w, doEscritorio({ setores: "contabil" }))).toEqual({ ok: true, arquivoId: "arq-1", duplicado: false });
    expect(m.db.company.findFirst).not.toHaveBeenCalled();
    expect(m.db.driveFolder.create).toHaveBeenNthCalledWith(1, { data: { tenantId: "t", companyId: null, parentId: null, name: "000_PLANILHAS DE CONTROLES" }, select: { id: true, name: true } });
    expect(m.db.driveFolder.create).toHaveBeenNthCalledWith(2, { data: { tenantId: "t", companyId: null, parentId: "nova-000_PLANILHAS DE CONTROLES", name: "2026" }, select: { id: true, name: true } });
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledTimes(1);
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledWith({
      data: [
        { folderId: "nova-000_PLANILHAS DE CONTROLES", tenantId: "t", sectorCode: "controladoria" },
        { folderId: "nova-000_PLANILHAS DE CONTROLES", tenantId: "t", sectorCode: "contabil" },
      ],
    });
    // A raiz nova trava o escritório (não há empresa para travar).
    expect(String(m.db.$queryRaw.mock.calls[0][0].join("?"))).toContain("FROM tenants");
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "t", folderId: "nova-2026" }));
    const reserva = m.db.driveNetworkFile.createMany.mock.calls[0][0].data[0];
    expect(reserva).toMatchObject({ tenantId: "t", companyId: null, escopoId: "escritorio", relativePath: "000_PLANILHAS DE CONTROLES/2026/controle.pdf" });
    expect(m.db.driveNetworkFile.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId_escopoId_pathHash_sha256: expect.objectContaining({ tenantId: "t", escopoId: "escritorio" }) } })
    );
    expect(m.receberEvento).toHaveBeenCalledWith(w, expect.objectContaining({ status: "SUCCESS", client: "Pastas do escritório" }));
  });

  it("sem setores, a raiz criada é só da Controladoria", async () => {
    await receberDaPastaDeRede(w, doEscritorio({ caminho: "TREINAMENTO/aula.pdf" }));
    expect(m.db.driveFolderSector.createMany).toHaveBeenCalledWith({ data: [{ folderId: "nova-TREINAMENTO", tenantId: "t", sectorCode: "controladoria" }] });
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "nova-TREINAMENTO" }));
  });

  it("a raiz que já existe é achada pelo nome comparável e fica com os setores que tem", async () => {
    m.pastas.push(interna("lic", "Licitações", null, { setores: ["comercial"] }));
    await receberDaPastaDeRede(w, doEscritorio({ caminho: "LICITAÇÕES/edital.pdf", setores: "contabil" }));
    expect(m.db.driveFolder.create).not.toHaveBeenCalled();
    expect(m.db.driveFolderSector.createMany).not.toHaveBeenCalled();
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "lic" }));
  });

  it("a raiz na lixeira não conta: cria outra", async () => {
    m.pastas.push(interna("velha", "Treinamento", null, { deletedAt: new Date() }));
    await receberDaPastaDeRede(w, doEscritorio({ caminho: "TREINAMENTO/aula.pdf" }));
    expect(m.guardarArquivo).toHaveBeenCalledWith(expect.objectContaining({ folderId: "nova-TREINAMENTO" }));
  });

  it("setor que não existe ou está desligado: 422 no Ops Center, sem criar pasta nem arquivo", async () => {
    await expect(receberDaPastaDeRede(w, doEscritorio({ setores: "contabil,rh" }))).rejects.toMatchObject({ status: 422, message: expect.stringContaining("rh") });
    expect(m.receberEvento).toHaveBeenCalledWith(w, expect.objectContaining({ status: "WARNING", client: "Pastas do escritório" }));
    expect(m.db.driveFolder.create).not.toHaveBeenCalled();
    expect(m.db.driveNetworkFile.createMany).not.toHaveBeenCalled();
    expect(m.guardarArquivo).not.toHaveBeenCalled();
  });

  it("Controladoria desligada no escritório: recusa, porque a pasta seria dela", async () => {
    m.setoresAtivos = ["contabil"];
    await expect(receberDaPastaDeRede(w, doEscritorio())).rejects.toMatchObject({ status: 422, message: expect.stringContaining("controladoria") });
  });

  it("o mesmo arquivo de novo não cria outro", async () => {
    m.db.driveNetworkFile.findUnique.mockResolvedValue({ driveFileId: "arq-0" });
    expect(await receberDaPastaDeRede(w, doEscritorio())).toEqual({ ok: true, arquivoId: "arq-0", duplicado: true });
    expect(m.guardarArquivo).not.toHaveBeenCalled();
    expect(m.db.driveFolder.create).not.toHaveBeenCalled();
  });

  it("nome com senha: entra com o nome limpo e o original vira nota; o nome não aparece em mais lugar nenhum", async () => {
    const original = "acessos senha 9876.pdf";
    await receberDaPastaDeRede(w, doEscritorio({ caminho: `RH/${original}` }));
    const gravado = m.guardarArquivo.mock.calls[0][0];
    expect(gravado.notaSigilosa).toBe(original);
    expect(gravado.arquivo.name).not.toContain("9876");
    expect(m.db.driveNetworkFile.createMany.mock.calls[0][0].data[0].relativePath).not.toContain("9876");
    expect(JSON.stringify(m.receberEvento.mock.calls)).not.toContain("9876");
  });

  it("a recusa de setor também não leva o nome com senha", async () => {
    await expect(receberDaPastaDeRede(w, doEscritorio({ caminho: "RH/acessos senha 9876.pdf", setores: "rh" }))).rejects.toMatchObject({ status: 422 });
    expect(JSON.stringify(m.receberEvento.mock.calls)).not.toContain("9876");
  });

  it("Arquivos desligados: 403; escopo desconhecido: 400", async () => {
    await expect(receberDaPastaDeRede(w, doEscritorio({ escopo: "outro" }))).rejects.toMatchObject({ status: 400 });
    m.moduloLigado = false;
    await expect(receberDaPastaDeRede(w, doEscritorio())).rejects.toMatchObject({ status: 403 });
  });

  it("o segundo arquivo não relê os setores nem as pastas", async () => {
    await receberDaPastaDeRede(w, doEscritorio());
    await receberDaPastaDeRede(w, doEscritorio({ caminho: "000_PLANILHAS DE CONTROLES/2026/outro.pdf" }));
    expect(m.db.driveFolder.create).toHaveBeenCalledTimes(2);
    expect(m.guardarArquivo).toHaveBeenLastCalledWith(expect.objectContaining({ folderId: "nova-2026" }));
  });
});

describe("limiteDaRede", () => {
  it("devolve o limite por arquivo que vale no servidor", () => {
    const r = limiteDaRede();
    expect(r.limiteBytes).toBeGreaterThan(0);
    expect(r.limite).toMatch(/^\d+ MB$/);
    expect(r.formatos).toBeTruthy();
  });
});
