import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ empresas: vi.fn(), documentos: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ company: { findMany: m.empresas }, fiscalDocument: { findMany: m.documentos } }) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setoresDoModulo: async () => null }));
const { conferirChavesNoAcervo, ErroDaConferencia, grupoDaEmpresa } = await import("./chavesServidor");

// A conferência de chaves contra o acervo (04/12/2026, MIG-1056, fase 4). Dados de exemplo.
const MATRIZ = { id: "c1", name: "Exemplo Comércio Ltda", displayName: null, cnpj: "11.222.333/0001-81" };
const FILIAL = { id: "c2", name: "Exemplo Comércio Ltda", displayName: "Exemplo Filial", cnpj: "11222333000262" };
const OUTRA = { id: "c3", name: "Outra Empresa Ltda", displayName: null, cnpj: "99888777000100" };
const NFE_A = "41261111222333000181550010000182041000000197";
const NFE_B = "41261111222333000181550010000182311000000208";
const CTE_FORA = "35261099888777000100570010000000771000000128";

beforeEach(() => {
  vi.clearAllMocks();
  m.empresas.mockResolvedValue([MATRIZ, FILIAL, OUTRA]);
});

describe("o grupo da empresa", () => {
  it("a empresa e as do escritório com a mesma raiz; nomes de todas", async () => {
    const g = await grupoDaEmpresa("t1", "c1");
    expect(g?.ids).toEqual(["c1", "c2"]);
    expect([...(g?.raizes ?? [])]).toEqual(["11222333"]);
    expect(g?.nomes.get("99888777000100")).toBe("Outra Empresa Ltda");
    expect(await grupoDaEmpresa("t1", "de-outro-escritorio")).toBeNull();
  });
});

describe("conferir as chaves no acervo", () => {
  it("lê pelo grupo e pela chave, sem as removidas na origem, e junta as notas da mesma chave", async () => {
    m.documentos.mockResolvedValue([
      { accessKey: NFE_A, origin: "SPED", renderizavel: false, situation: "AUTORIZADA", issuerName: "Exemplo Comércio Ltda" },
      { accessKey: NFE_A, origin: "UPLOAD", renderizavel: true, situation: "CANCELADA", issuerName: "Exemplo Comércio Ltda" },
      { accessKey: NFE_B, origin: "SPED", renderizavel: false, situation: "AUTORIZADA", issuerName: "Exemplo Comércio Ltda" },
    ]);
    const grupo = (await grupoDaEmpresa("t1", "c1"))!;
    const r = await conferirChavesNoAcervo("t1", grupo, `${NFE_A}\n${NFE_B}\n${CTE_FORA}\n${NFE_A.slice(0, 43)}0`);
    expect(m.documentos).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t1", companyId: { in: ["c1", "c2"] }, accessKey: { in: [NFE_A, NFE_B, CTE_FORA] }, removedAtOrigin: false } }));
    expect(r.contagem).toEqual({ no_sistema: 1, so_catalogo: 1, nao_encontrada: 1, chave_invalida: 1 });
    expect(r.canceladas).toBe(1);
    expect(r.faltantes).toEqual([{ cnpjEmitente: "99888777000100", emitente: "Outra Empresa Ltda", emissao: "10/2026", modelo: "CT-e", quantidade: 1, doGrupo: false }]);
  });
  it("sem chave nenhuma, recusa com o motivo, sem ler o banco", async () => {
    const grupo = (await grupoDaEmpresa("t1", "c1"))!;
    await expect(conferirChavesNoAcervo("t1", grupo, "nada aqui")).rejects.toBeInstanceOf(ErroDaConferencia);
    expect(m.documentos).not.toHaveBeenCalled();
  });
});
