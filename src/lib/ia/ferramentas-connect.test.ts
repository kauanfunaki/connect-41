import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  prisma: { company: { findMany: vi.fn(), findFirst: vi.fn() }, fiscalDocument: { findMany: vi.fn() }, driveFile: { findMany: vi.fn() } },
  buscar: vi.fn(), anexos: vi.fn(), podeNoModulo: vi.fn(), pastas: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.prisma }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: m.podeNoModulo }));
vi.mock("@/lib/drive/buscaServidor", () => ({ buscarEmTodasAsEmpresas: m.buscar }));
vi.mock("@/lib/drive/doConnect", () => ({ buscarNoDoConnect: m.anexos, ROTULO_DA_ORIGEM: { transferencias: "Transferências entre setores" } }));
vi.mock("@/lib/drive/servidor", () => ({ pastasDoEscopo: m.pastas }));
vi.mock("@/lib/busca/buscaGeral", () => ({ buscarNoConnect: vi.fn() }));

import { AGENT_CATALOG } from "./catalogo";
import { AGENTES_DO_CHAT } from "./chat/regras";
import { FERRAMENTAS_DO_CONNECT, termosParaOsArquivos } from "./ferramentas-connect";

const EMPRESA = "11111111-1111-4111-8111-111111111111";
const OUTRA = "22222222-2222-4222-8222-222222222222";
const pessoa = { userId: "u", tenantId: "t", homeTenantId: "t", role: "SECTOR_USER" as const, sectors: ["dp"], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: "dp", originSector: null };
const ctx = { tenantId: "t", userId: "u", escopo: {}, pessoa };
const achado = (nome: string, empresa: string, pasta = "Fiscal › 02-2026") => ({ id: nome, nome, tamanho: 1, previa: true, modificadoEm: "2026-02-10T12:00:00.000Z", empresa: { id: empresa, nome: "Transportadora", cnpj: null }, pastaId: "p1", pastaRotulo: pasta, vinculo: null });
const usar = (nome: string, args: Record<string, unknown>, c: object = ctx) => FERRAMENTAS_DO_CONNECT[nome]!.executar!(args, c as never) as Promise<Record<string, unknown>>;

beforeEach(() => {
  vi.clearAllMocks();
  m.prisma.company.findMany.mockResolvedValue([{ id: EMPRESA, name: "TRANSPORTADORA", displayName: null }]);
  m.buscar.mockResolvedValue({ itens: [], temMais: false });
  m.anexos.mockResolvedValue({ itens: [], temMais: false });
  m.podeNoModulo.mockResolvedValue(false);
});

describe("termosParaOsArquivos", () => {
  it.each([
    ["NF1234 da modelo", ["1234 modelo", "1234"]],
    ["onde nota fiscal 1234/1000", ["1234 onde", "1234"]],
    ["nfs-e nº 1234 modelo", ["1234 modelo", "1234"]],
    ["contrato social da padaria", ["contrato social padaria"]],
    ["guia do DAS 11/2026?", ["guia DAS"]],
    ["", []],
  ])("%s", (pedido, termos) => {
    expect(termosParaOsArquivos(pedido).termos).toEqual(termos);
  });
});

describe("buscar_nos_arquivos", () => {
  it("diz a pasta exata, com o link dela", async () => {
    m.buscar.mockResolvedValueOnce({ itens: [achado("NFSe_1234.pdf", EMPRESA)], temMais: false });
    const r = await usar("buscar_nos_arquivos", { termo: "NF1234 da transportadora" });
    expect(m.buscar).toHaveBeenCalledWith(pessoa, expect.objectContaining({ palavras: ["1234", "transportadora"] }));
    expect(r.arquivos).toEqual([{ nome: "NFSe_1234.pdf", empresa: "Transportadora", pasta: "Fiscal › 02-2026", modificadoEm: "10/02/2026", link: `[Abrir a pasta 02-2026](/arquivos/empresa/${EMPRESA}?pasta=p1)` }]);
  });

  it("só com o número, não entrega o arquivo de outra empresa", async () => {
    m.buscar.mockResolvedValueOnce({ itens: [], temMais: false }).mockResolvedValueOnce({ itens: [achado("1234.pdf", OUTRA)], temMais: false });
    const r = await usar("buscar_nos_arquivos", { termo: "1234 transportadora" });
    expect(r.arquivos).toEqual([]);
    expect(r.aviso).toMatch(/Nenhum arquivo/);
  });

  it("sem arquivo, aponta a nota em Documentos fiscais só para quem abre a tela", async () => {
    m.prisma.fiscalDocument.findMany.mockResolvedValue([{ id: "d1", type: "NFSE", number: "1234", issuerName: "FORNECEDOR", issuedAt: new Date("2026-02-10T12:00:00Z") }]);
    expect(await usar("buscar_nos_arquivos", { termo: "1234 transportadora" })).not.toHaveProperty("existeEmDocumentosFiscais");
    expect(m.prisma.fiscalDocument.findMany).not.toHaveBeenCalled();
    m.podeNoModulo.mockResolvedValue(true);
    const r = await usar("buscar_nos_arquivos", { termo: "1234 transportadora" });
    expect(r.existeEmDocumentosFiscais).toEqual([{ emitente: "FORNECEDOR", emitidaEm: "10/02/2026", link: "[Nota 1234 em Documentos fiscais](/documentos-fiscais/d1)" }]);
    expect(m.prisma.fiscalDocument.findMany.mock.calls[0]![0].where).toMatchObject({ tenantId: "t", companyId: { in: [EMPRESA] } });
  });

  it("sem a pessoa, ou com a de outro escritório, não consulta", async () => {
    await expect(usar("buscar_nos_arquivos", { termo: "x1" }, { ...ctx, pessoa: undefined })).rejects.toThrow(/pessoa da equipe/);
    await expect(usar("buscar_nos_arquivos", { termo: "x1" }, { ...ctx, pessoa: { ...pessoa, tenantId: "outro" } })).rejects.toThrow(/pessoa da equipe/);
    expect(m.buscar).not.toHaveBeenCalled();
  });
});

describe("buscar_nos_arquivos nos anexos das telas", () => {
  it("acha o anexo de uma transferência sem citar a empresa, e com ela citada, só o dela", async () => {
    const item = (empresa: string) => ({ origem: "transferencias", id: "a" + empresa, nome: "contrato.pdf", tamanho: 1, enviadoEm: "2026-12-10T12:00:00.000Z", enviadoPor: null, peloCliente: false, contexto: "Transferência nº 3 · Abertura", baixar: "/x", abrirNaOrigem: "/transferencias/tra-3", previa: true, empresa: { id: empresa, nome: "Empresa " + empresa } });
    m.anexos.mockResolvedValue({ itens: [item(EMPRESA), item(OUTRA)], temMais: false });
    m.prisma.company.findMany.mockResolvedValueOnce([]);
    const semEmpresa = await usar("buscar_nos_arquivos", { termo: "contrato" });
    expect((semEmpresa.anexosNasTelas as unknown[]).length).toBe(2);
    expect(semEmpresa.anexosNasTelas).toContainEqual(expect.objectContaining({ onde: "Transferências entre setores › Transferência nº 3 · Abertura", link: "[Abrir em Transferências entre setores](/transferencias/tra-3)" }));
    const comEmpresa = await usar("buscar_nos_arquivos", { termo: "contrato transportadora" });
    expect((comEmpresa.anexosNasTelas as { empresa: string }[]).map((a) => a.empresa)).toEqual(["Empresa " + EMPRESA]);
    expect(m.anexos).toHaveBeenCalledWith(pessoa, ["contrato", "transportadora"], 40);
  });
});

describe("ver_pasta_dos_arquivos", () => {
  it("não mostra nem abre a pasta de um setor que a pessoa não vê", async () => {
    m.prisma.company.findFirst.mockResolvedValue({ id: EMPRESA, name: "TRANSPORTADORA", displayName: null });
    const p = (id: string, setores: string[], parentId: string | null = null) => ({ id, name: id, parentId, companyId: EMPRESA, systemKey: null, sharedWithPortal: false, deletedAt: null, setores });
    m.pastas.mockResolvedValue([p("geral", []), p("fiscal", ["fiscal"]), p("dentro", [], "fiscal")]);
    expect((await usar("ver_pasta_dos_arquivos", { empresaId: EMPRESA, pastaId: "" })).pastas).toEqual([{ pastaId: "geral", nome: "geral" }]);
    await expect(usar("ver_pasta_dos_arquivos", { empresaId: EMPRESA, pastaId: "dentro" })).rejects.toThrow(/não tem acesso/);
    expect(m.prisma.driveFile.findMany).not.toHaveBeenCalled();
  });
});

describe("ler_tela", () => {
  it("sem sessão de navegador, ou com um id que não é id, recusa", async () => {
    await expect(usar("ler_tela", { caminho: "/pagar", empresaId: "", parte: 1 })).rejects.toThrow(/não está disponível/);
    await expect(usar("ler_tela", { caminho: "/pagar", empresaId: "a; c41_foco=b", parte: 1 })).rejects.toThrow(/empresaId/);
  });
});

it("toda Ceci da equipe tem o Connect inteiro, e só ela", () => {
  for (const a of AGENT_CATALOG) {
    const tem = Object.keys(FERRAMENTAS_DO_CONNECT).filter((f) => a.ferramentas.includes(f));
    expect(tem.length, a.code).toBe(AGENTES_DO_CHAT.has(a.code) ? Object.keys(FERRAMENTAS_DO_CONNECT).length : 0);
  }
});
