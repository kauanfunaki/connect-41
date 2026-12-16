import { beforeEach, describe, expect, it, vi } from "vitest";
import { cadastroDaFicha } from "@/lib/contatos/empresasDoAcessorias";
import { camposDaConsultaDoCnpj } from "./consultaDoCnpj";

// O cadastro comum à Nova empresa e a "Trazer do Acessórias" (16/12/2026, FUN-1388). CNPJs de exemplo.
const prisma = { company: { findFirst: vi.fn(async (): Promise<unknown> => null), create: vi.fn(async (a: { data: Record<string, unknown> }) => ({ id: "c1", number: a.data.number })) } };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
const logAudit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audit", () => ({ logAudit }));
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({ criarComNumero: async (_t: string, _id: string, criar: (tx: unknown, n: number) => unknown) => criar(prisma, 7) }));
const { cadastrarEmpresa } = await import("./cadastro");

const CNPJ = "11222333000181";
const dados = (cnpj: string, receita: Record<string, unknown> | null = null) => {
  const c = receita && camposDaConsultaDoCnpj(receita);
  return cadastroDaFicha({
    cnpj,
    nome: "Empresa Exemplo",
    ficha: { ID: 12, Razao: "Empresa Exemplo Ltda", Fantasia: "Exemplo", Telefone: "4133330000", UF: "PR", Regime: "Lucro Real", InscricoesEstaduais: [{ IE: "1", UF: "SP" }, { IE: "2", UF: "PR" }] },
    receita: c && { ...c.troca, ...c.completa },
    matrizId: null,
  });
};

beforeEach(() => vi.clearAllMocks());

describe("cadastrarEmpresa", () => {
  it("grava com o número, o regime em campos, a inscrição da UF e a Auditoria", async () => {
    const r = await cadastrarEmpresa({ tenantId: "t1", userId: "u1", origem: "Acessórias", data: dados(CNPJ, { razao_social: "OUTRA", cep: "80000000", municipio: "CURITIBA", uf: "PR", data_inicio_atividade: "2020-01-31", cnae_fiscal: 6920601 }) });
    expect(r).toMatchObject({ id: "c1", number: 7 });
    expect(prisma.company.create.mock.calls[0][0].data).toMatchObject({
      tenantId: "t1",
      name: "Empresa Exemplo Ltda",
      cnpj: CNPJ,
      taxRegimeKind: "LUCRO_REAL",
      stateRegistration: "2",
      zipCode: "80000-000",
      cnaePrincipal: "6920-6/01",
      foundationDate: new Date("2020-01-31T00:00:00.000Z"),
      phone: "(41) 3333-0000",
    });
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "company.create", metadata: { name: "Empresa Exemplo Ltda", origem: "Acessórias" } }));
  });

  it("recusa o CNPJ inválido e o que já tem ficha, sem gravar", async () => {
    expect(await cadastrarEmpresa({ tenantId: "t1", userId: "u1", data: dados("11222333000180") })).toEqual({ error: "CNPJ inválido." });
    prisma.company.findFirst.mockResolvedValueOnce({ id: "outra" });
    expect(await cadastrarEmpresa({ tenantId: "t1", userId: "u1", data: dados(CNPJ) })).toEqual({ error: "Já existe um cadastro com este CNPJ." });
    expect(prisma.company.create).not.toHaveBeenCalled();
  });
});
