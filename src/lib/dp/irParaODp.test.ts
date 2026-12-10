import { beforeEach, describe, expect, it, vi } from "vitest";

// O atalho da ficha para a tela do DP (08/12/2026, BUG-1273): a empresa é a
// da ficha e, sem ela, a do contrato; a pessoa fora da lista ganha o motivo.

const db = vi.hoisted(() => ({ person: { findFirst: vi.fn() } }));
const nav = vi.hoisted(() => ({ redirect: vi.fn((url: string) => { throw new Error(`REDIRECT ${url}`); }), notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }) }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("next/navigation", () => nav);
vi.mock("@/lib/enderecoCurtoServidor", () => ({ registroDaRota: vi.fn(async (_e: string, _t: string, id: string) => ({ id, number: 1 })) }));
vi.mock("@/lib/auth/scope", () => ({ scopedPersonWhere: vi.fn(async () => ({ tenantId: "t1" })) }));

const { irParaODp, pessoaPedidaForaDaTela } = await import("./irParaODpServidor");
const ctx = { userId: "u1", tenantId: "t1", role: "ADMIN", sectors: [] } as never;

beforeEach(() => vi.clearAllMocks());

describe("irParaODp", () => {
  it("a empresa da ficha; sem ela, a do contrato", async () => {
    db.person.findFirst.mockResolvedValue({ id: "p1", currentCompanyId: "c1", dp2Vinculo: { companyId: "c9" } });
    await expect(irParaODp(ctx, "p1", "ferias")).rejects.toThrow("REDIRECT /dp2/ferias?empresa=c1&pessoa=p1");
    db.person.findFirst.mockResolvedValue({ id: "p1", currentCompanyId: null, dp2Vinculo: { companyId: "c9" } });
    await expect(irParaODp(ctx, "p1", "rescisao")).rejects.toThrow("REDIRECT /dp2/rescisoes?empresa=c9&pessoa=p1");
  });

  it("o ASO abre a janela do S-2220 da pessoa no eSocial", async () => {
    db.person.findFirst.mockResolvedValue({ id: "p1", currentCompanyId: "c1", dp2Vinculo: null });
    await expect(irParaODp(ctx, "p1", "aso")).rejects.toThrow("REDIRECT /dp2/esocial?empresa=c1&gerar=S-2220&pessoa=p1");
  });
});

describe("pessoaPedidaForaDaTela", () => {
  it("lê a pessoa no alcance de quem pede e diz o motivo", async () => {
    db.person.findFirst.mockResolvedValue({ name: "Ana", currentCompanyId: "c1", dismissalDate: null, employmentStatus: "ADMISSAO_EM_ANDAMENTO", dp2Vinculo: null });
    const r = await pessoaPedidaForaDaTela(ctx, "p1", "ferias", "c1");
    expect(r?.texto).toMatch(/Ana ainda não tem contrato no DP.*A admissão ainda está em andamento/);
    expect(db.person.findFirst.mock.calls[0][0].where).toMatchObject({ id: "p1", type: "COLABORADOR", tenantId: "t1" });
  });

  it("estagiário (sem vínculo de emprego) não tem férias", async () => {
    db.person.findFirst.mockResolvedValue({ name: "Bia", currentCompanyId: "c1", dismissalDate: null, employmentStatus: "ATIVO", dp2Vinculo: { categoria: "901" } });
    expect((await pessoaPedidaForaDaTela(ctx, "p1", "ferias", "c1"))?.texto).toMatch(/sem vínculo de emprego/);
  });

  it("fora do alcance (ou inexistente): nada", async () => {
    db.person.findFirst.mockResolvedValue(null);
    expect(await pessoaPedidaForaDaTela(ctx, "p1", "ferias", "c1")).toBeNull();
  });
});
