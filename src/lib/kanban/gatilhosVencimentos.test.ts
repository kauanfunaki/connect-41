import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O 2º grupo dos gatilhos dos quadros (02/12/2026, funcionalidade-955):
// licença e certidão perto de vencer abrem tarefa uma vez só.
const prisma = {
  gatilhoDoQuadro: { findMany: vi.fn() },
  disparoDoGatilho: { findMany: vi.fn() },
  pipeline: { findFirst: vi.fn() },
  license: { findMany: vi.fn() },
  certidao: { findMany: vi.fn() },
  financeEntry: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const modulos = vi.hoisted(() => ({ isModuleEnabled: vi.fn() }));
vi.mock("@/lib/modules", () => modulos);
vi.mock("@/lib/sectorUsers", () => ({ getSectorUsers: vi.fn().mockResolvedValue([{ id: "u-ana", name: "Ana" }]) }));
const criadas: { title: string; description: string; dueDate: Date | null; origemId: string }[] = [];
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({
  criarComNumero: vi.fn(async (_tipo: string, _tenant: string, fn: (tx: unknown, n: number) => Promise<unknown>) => {
    let item: { title: string; description: string; dueDate: Date | null } | null = null;
    const tx = {
      pipelineItem: { create: vi.fn(async ({ data }: { data: { title: string; description: string; dueDate: Date | null } }) => { item = data; return { id: "item" }; }) },
      disparoDoGatilho: { create: vi.fn(async ({ data }: { data: { origemId: string } }) => { criadas.push({ ...item!, origemId: data.origemId }); }) },
    };
    return fn(tx, 1);
  }),
}));

const { rodarGatilhosDosQuadros } = await import("./gatilhosServidor");

const gatilho = (evento: string) => ({ id: `g-${evento}`, tenantId: "t1", sectorCode: "societario", pipelineId: "q1", evento, stageId: null, responsavelId: "u-ana", createdAt: new Date("2026-11-01T12:00:00Z") });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T15:00:00Z")); // 02/12/2026, 12h em Brasília
  vi.clearAllMocks();
  criadas.length = 0;
  modulos.isModuleEnabled.mockResolvedValue(true);
  prisma.pipeline.findFirst.mockResolvedValue({ stages: [{ id: "entrada" }] });
  prisma.disparoDoGatilho.findMany.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe("gatilhos de vencimento do Societário", () => {
  it("a licença na antecedência abre a tarefa com o vencimento como prazo; a de longe não", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("licenca.vencendo")]);
    prisma.license.findMany.mockResolvedValue([
      { id: "lic-perto", kind: "Alvará de Funcionamento", expiresAt: new Date("2026-12-20T15:00:00Z"), company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } },
      { id: "lic-longe", kind: "Licença Sanitária", expiresAt: new Date("2027-01-20T15:00:00Z"), company: { name: "OUTRA LTDA", displayName: null } },
    ]);
    expect(await rodarGatilhosDosQuadros()).toEqual({ gatilhos: 1, abertas: 1 });
    expect(criadas).toEqual([
      expect.objectContaining({ title: "Renovar Alvará de Funcionamento — Padaria Exemplo (vence 20/12/2026)", origemId: "lic-perto:2026-12-20", dueDate: new Date("2026-12-20T00:00:00Z") }),
    ]);
    expect(criadas[0].description).toContain('href="/licencas"');
  });

  it("o que já abriu não abre de novo", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("licenca.vencendo")]);
    prisma.license.findMany.mockResolvedValue([{ id: "lic-perto", kind: "Alvará", expiresAt: new Date("2026-12-20T15:00:00Z"), company: { name: "P", displayName: null } }]);
    prisma.disparoDoGatilho.findMany.mockResolvedValue([{ origemId: "lic-perto:2026-12-20" }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(criadas).toEqual([]);
  });

  it("sem o módulo de licenças ligado, não lê nem abre", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("licenca.vencendo")]);
    modulos.isModuleEnabled.mockResolvedValue(false);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(prisma.license.findMany).not.toHaveBeenCalled();
  });

  it("a certidão vale a mais nova da empresa e tipo: a renovada não abre tarefa", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("certidao.vencendo")]);
    const empresa = { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" };
    prisma.certidao.findMany
      .mockResolvedValueOnce([{ companyId: "c1" }, { companyId: "c2" }])
      .mockResolvedValueOnce([
        // c1: a Federal foi renovada (a mais nova vale até 2027); a FGTS vence em 10/12.
        { id: "cert-nova", companyId: "c1", tipo: "FEDERAL", validaAte: "2027-05-30", company: empresa },
        { id: "cert-velha", companyId: "c1", tipo: "FEDERAL", validaAte: "2026-12-10", company: empresa },
        { id: "cert-fgts", companyId: "c1", tipo: "FGTS", validaAte: "2026-12-10", company: empresa },
      ]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(criadas).toEqual([expect.objectContaining({ title: "Renovar Certidão FGTS — Padaria Exemplo (vence 10/12/2026)", origemId: "cert-fgts:2026-12-10" })]);
  });
});

// O 8º grupo (02/12/2026): as contas a pagar do BPO, juntas por empresa e dia.
describe("gatilho das contas a pagar a vencer", () => {
  const empresa = { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" };
  const conta = (id: string, companyId: string, dia: string, valor: number) => ({ companyId, dueDate: new Date(`${dia}T00:00:00Z`), amount: valor, description: `Nota ${id}`, counterparty: { name: "Fornecedor" }, company: empresa });

  it("junta as contas da empresa no mesmo dia numa tarefa, com o total; a de longe fica de fora", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("bpo.contas_a_vencer")]);
    prisma.financeEntry.findMany.mockResolvedValue([
      conta("1", "c1", "2026-12-04", 100),
      conta("2", "c1", "2026-12-04", 50.5),
      conta("3", "c1", "2026-12-05", 10),
    ]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(2);
    expect(prisma.financeEntry.findMany.mock.calls[0][0].where).toMatchObject({ kind: "PAGAR", status: { notIn: ["PAGO", "CANCELADO"] }, paidAt: null });
    expect(criadas.map((c) => c.title)).toEqual([
      "Pagar 2 contas — Padaria Exemplo (vencem 04/12/2026)",
      "Pagar 1 conta — Padaria Exemplo (vence 05/12/2026)",
    ]);
    expect(criadas[0].origemId).toBe("c1:2026-12-04");
    expect(criadas[0].description).toContain("150,50");
    expect(criadas[0].dueDate).toEqual(new Date("2026-12-04T00:00:00Z"));
  });

  it("o dia que já abriu tarefa não abre outra", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("bpo.contas_a_vencer")]);
    prisma.financeEntry.findMany.mockResolvedValue([conta("1", "c1", "2026-12-04", 100)]);
    prisma.disparoDoGatilho.findMany.mockResolvedValue([{ origemId: "c1:2026-12-04" }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
  });
});
