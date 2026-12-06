import { beforeEach, describe, expect, it, vi } from "vitest";

// Os endereços antigos da Cobertura e das Questões fiscais levam ao Progresso
// (06/12/2026, MEL-1132): o estabelecimento do motor vira a empresa do Connect.
const mocks = vi.hoisted(() => ({ abrirMotor: vi.fn(), estabelecimentos: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1" }), canViewSector: () => true }));
vi.mock("@/lib/auth/scope", () => ({ scopedCompanyWhere: async () => ({}) }));
vi.mock("@/lib/modules", () => ({ getTenantModuleStates: async () => [] }));
vi.mock("@/lib/empresas/ultimaEmpresa", () => ({ escolherEmpresaDaTela: async () => ({}) }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ abrirMotor: mocks.abrirMotor, estabelecimentosDaRaiz: mocks.estabelecimentos }));
const { hrefDoProgressoPelaUrl } = await import("./mesDoFiscal");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.abrirMotor.mockResolvedValue({ raizes: ["12345678"] });
  mocks.estabelecimentos.mockResolvedValue({ visiveis: [{ id: 3, companyId: "c3" }, { id: 4, companyId: "c4" }] });
});

describe("o Progresso a partir de um endereço antigo", () => {
  it("a empresa da URL vale como veio, com a competência", async () => {
    expect(await hrefDoProgressoPelaUrl({ empresa: "c1", competencia: "2026-11", situacao: "bloqueiam" })).toBe("/sped-fiscal/motor?empresa=c1&competencia=2026-11");
    expect(mocks.abrirMotor).not.toHaveBeenCalled();
  });
  it("o estabelecimento do motor vira a empresa do Connect que a pessoa vê", async () => {
    expect(await hrefDoProgressoPelaUrl({ raiz: "12345678", estab: "4", competencia: "2026-10" })).toBe("/sped-fiscal/motor?empresa=c4&competencia=2026-10");
    expect(mocks.estabelecimentos).toHaveBeenCalledWith("t1", "12345678");
  });
  it("raiz fora do alcance, estabelecimento que não se acha ou competência inválida ficam de fora", async () => {
    expect(await hrefDoProgressoPelaUrl({ raiz: "99999999", estab: "3", competencia: "2026-13" })).toBe("/sped-fiscal/motor");
    expect(mocks.estabelecimentos).not.toHaveBeenCalled();
    expect(await hrefDoProgressoPelaUrl({ raiz: "12345678", estab: "9", competencia: "2026-10" })).toBe("/sped-fiscal/motor?competencia=2026-10");
    expect(await hrefDoProgressoPelaUrl({ raiz: "12345678" })).toBe("/sped-fiscal/motor");
  });
  it("se o motor falhar, o Progresso abre sem a empresa, sem derrubar o redirecionamento", async () => {
    mocks.estabelecimentos.mockRejectedValueOnce(new Error("fora do ar"));
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await hrefDoProgressoPelaUrl({ raiz: "12345678", estab: "3", competencia: "2026-10" })).toBe("/sped-fiscal/motor?competencia=2026-10");
    erro.mockRestore();
  });
});
