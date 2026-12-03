import { beforeEach, describe, expect, it, vi } from "vitest";

// Os gatilhos de registro novo (02/12/2026, funcionalidade-955, 3º grupo em
// diante): o que foi criado depois de ligado o gatilho vira uma tarefa só.
const prisma = {
  gatilhoDoQuadro: { findMany: vi.fn() },
  disparoDoGatilho: { findMany: vi.fn() },
  pipeline: { findFirst: vi.fn() },
  serviceRequest: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const modulos = vi.hoisted(() => ({ isModuleEnabled: vi.fn() }));
vi.mock("@/lib/modules", () => modulos);
vi.mock("@/lib/sectorUsers", () => ({ getSectorUsers: vi.fn().mockResolvedValue([]) }));
const criadas: { title: string; description: string; dueDate: Date | null; origemId: string; origemTipo: string }[] = [];
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({
  criarComNumero: vi.fn(async (_tipo: string, _tenant: string, fn: (tx: unknown, n: number) => Promise<unknown>) => {
    let item: { title: string; description: string; dueDate: Date | null } | null = null;
    const tx = {
      pipelineItem: { create: vi.fn(async ({ data }: { data: { title: string; description: string; dueDate: Date | null } }) => { item = data; return { id: "item" }; }) },
      disparoDoGatilho: { create: vi.fn(async ({ data }: { data: { origemId: string; origemTipo: string } }) => { criadas.push({ ...item!, origemId: data.origemId, origemTipo: data.origemTipo }); }) },
    };
    return fn(tx, 1);
  }),
}));

const { rodarGatilhosDosQuadros } = await import("./gatilhosServidor");

const ligadoEm = new Date("2026-12-01T12:00:00Z");
const gatilho = (evento: string, sectorCode: string) => ({ id: `g-${evento}`, tenantId: "t1", sectorCode, pipelineId: "q1", evento, stageId: null, responsavelId: null, createdAt: ligadoEm });

beforeEach(() => {
  vi.clearAllMocks();
  criadas.length = 0;
  modulos.isModuleEnabled.mockResolvedValue(true);
  prisma.pipeline.findFirst.mockResolvedValue({ stages: [{ id: "entrada" }] });
  prisma.disparoDoGatilho.findMany.mockResolvedValue([]);
});

describe("solicitação do portal chegou ao setor", () => {
  it("busca só as do setor do gatilho, depois de ligado, e abre a tarefa com o prazo de resposta", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    const prazo = new Date("2026-12-04T20:00:00Z");
    prisma.serviceRequest.findMany.mockResolvedValue([
      { id: "s1", number: 12, description: "Preciso da   segunda via\n da guia <urgente>", responseDue: prazo, subject: { label: "Segunda via de guia" }, company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } },
    ]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    const where = prisma.serviceRequest.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: "t1", sectorCode: "fiscal" });
    expect(where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(ligadoEm.getTime());
    expect(criadas).toEqual([expect.objectContaining({ title: "Solicitação nº 12 — Segunda via de guia · Padaria Exemplo", origemId: "s1", origemTipo: "ServiceRequest", dueDate: prazo })]);
    expect(criadas[0].description).toContain("Preciso da segunda via da guia &lt;urgente&gt;");
    expect(criadas[0].description).toContain('href="/solicitacoes/');
  });

  it("o que já abriu fica de fora da busca", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    prisma.disparoDoGatilho.findMany.mockResolvedValue([{ origemId: "s1" }]);
    prisma.serviceRequest.findMany.mockResolvedValue([]);
    await rodarGatilhosDosQuadros();
    expect(prisma.serviceRequest.findMany.mock.calls[0][0].where.id).toEqual({ notIn: ["s1"] });
    expect(criadas).toEqual([]);
  });

  it("sem o módulo de solicitações, não lê", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    modulos.isModuleEnabled.mockResolvedValue(false);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(prisma.serviceRequest.findMany).not.toHaveBeenCalled();
  });
});
