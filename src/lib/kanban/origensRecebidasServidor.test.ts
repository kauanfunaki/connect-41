import { beforeEach, describe, expect, it, vi } from "vitest";

// Transferência e chamado recebidos viram tarefa do Quadro (18/12/2026, FUN-1472).
const prisma = {
  aberturaAutomatica: { findMany: vi.fn() },
  pipeline: { findFirst: vi.fn() },
  handoffSector: { findMany: vi.fn() },
  helpdeskTicket: { findMany: vi.fn(), findFirst: vi.fn() },
  company: { findMany: vi.fn() },
  person: { findMany: vi.fn() },
  pipelineItem: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  pipelineStage: { findFirst: vi.fn() },
  activity: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/sectors", async (original) => ({ ...(await original<typeof import("@/lib/sectors")>()), getSectorMaps: vi.fn().mockResolvedValue({ labels: { societario: "Societário" } }) }));
const criadas: Record<string, unknown>[] = [];
let duplicada = false;
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({
  criarComNumero: vi.fn(async (_tipo: string, _tenant: string, fn: (tx: unknown, n: number) => Promise<unknown>) =>
    fn(
      {
        pipelineItem: {
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            if (duplicada) throw Object.assign(new Error("unique"), { code: "P2002" });
            criadas.push(data);
            return { id: "item" };
          }),
        },
      },
      7,
    ),
  ),
}));

const { abrirTarefasRecebidas, concluirTarefaDaOrigem, sincronizarChamadoNoQuadro } = await import("./origensRecebidasServidor");

const salvaEm = new Date(Date.now() - 60_000);
const config = (origem: string) => ({ tenantId: "t1", sectorCode: "fiscal", origem, pipelineId: "q1", updatedAt: salvaEm });

beforeEach(() => {
  vi.clearAllMocks();
  criadas.length = 0;
  duplicada = false;
  prisma.pipeline.findFirst.mockResolvedValue({ stages: [{ id: "entrada" }] });
  prisma.company.findMany.mockResolvedValue([{ id: "c1", name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" }]);
  prisma.person.findMany.mockResolvedValue([]);
});

describe("abrir a tarefa da origem recebida", () => {
  it("só as opções ligadas e com lista, das duas origens", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([]);
    await abrirTarefasRecebidas({ tenantId: "t1" });
    expect(prisma.aberturaAutomatica.findMany.mock.calls[0][0].where).toEqual({
      ativo: true,
      pipelineId: { not: null },
      origem: { in: ["TRANSFERENCIA_RECEBIDA", "CHAMADO_RECEBIDO"] },
      tenantId: "t1",
    });
  });

  it("a parte da transferência vira tarefa com a empresa, o prazo, a prioridade, os responsáveis e a coluna da origem", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([config("TRANSFERENCIA_RECEBIDA")]);
    prisma.handoffSector.findMany.mockResolvedValue([
      {
        id: "p1",
        instruction: "Conferir o saldo",
        assignees: [{ userId: "ana" }],
        tasks: [],
        handoff: { number: 8, subject: "Baixa de CNPJ", description: "Geral", fromSector: "societario", priority: "URGENT", prazo: new Date("2026-12-20T00:00:00Z"), entityType: "COMPANY", entityId: "c1" },
      },
    ]);
    expect(await abrirTarefasRecebidas()).toBe(1);
    // Só as partes sem tarefa, do setor, abertas, e depois de salva a opção.
    expect(prisma.handoffSector.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: "t1", sectorCode: "fiscal", status: { in: ["NEW", "IN_PROGRESS"] }, createdAt: { gte: salvaEm }, tarefaDoQuadro: { is: null } });
    expect(criadas[0]).toMatchObject({
      number: 7,
      pipelineId: "q1",
      stageId: "entrada",
      title: "Transferência nº 8 — Baixa de CNPJ · Padaria Exemplo",
      priority: 2,
      dueDate: new Date("2026-12-20T00:00:00Z"),
      entityType: "COMPANY",
      entityId: "c1",
      assignees: { create: [{ userId: "ana" }] },
      handoffSectorId: "p1",
    });
    expect(String(criadas[0].description)).toContain("Abrir a transferência nº 8");
  });

  it("o chamado vira tarefa com o prazo de solução e o responsável do chamado", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([config("CHAMADO_RECEBIDO")]);
    const prazo = new Date("2026-12-22T21:00:00Z");
    prisma.helpdeskTicket.findMany.mockResolvedValue([{ id: "h1", number: 45, title: "Sem acesso", description: "Não entra", priority: "ALTA", assignees: [{ userId: "bia" }], cycles: [{ resolutionDueAt: prazo }] }]);
    expect(await abrirTarefasRecebidas()).toBe(1);
    expect(prisma.helpdeskTicket.findMany.mock.calls[0][0].where).toMatchObject({ handlingSectorCode: "fiscal", tarefaDoQuadro: { is: null } });
    expect(criadas[0]).toMatchObject({ title: "Chamado nº 45 — Sem acesso", priority: 1, dueDate: prazo, helpdeskTicketId: "h1", assignees: { create: [{ userId: "bia" }] } });
    expect(String(criadas[0].description)).toContain("Abrir o chamado nº 45");
  });

  it("a mesma origem não vira duas tarefas: a coluna única barra e a passada segue", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([config("CHAMADO_RECEBIDO")]);
    prisma.helpdeskTicket.findMany.mockResolvedValue([{ id: "h1", number: 45, title: "Sem acesso", description: "", priority: "MEDIA", assignees: [], cycles: [] }]);
    duplicada = true;
    expect(await abrirTarefasRecebidas()).toBe(0);
  });

  it("lista que saiu do setor: não abre nada", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([config("CHAMADO_RECEBIDO")]);
    prisma.helpdeskTicket.findMany.mockResolvedValue([{ id: "h1", number: 45, title: "Sem acesso", description: "", priority: "MEDIA", assignees: [], cycles: [] }]);
    prisma.pipeline.findFirst.mockResolvedValue(null);
    expect(await abrirTarefasRecebidas()).toBe(0);
    expect(criadas).toHaveLength(0);
  });
});

describe("concluir junto com a origem", () => {
  it("leva a tarefa para a coluna concluída e grava a conclusão e o histórico", async () => {
    prisma.pipelineItem.findFirst.mockResolvedValue({ id: "i1", pipelineId: "q1", stage: { isTerminal: false } });
    prisma.pipelineStage.findFirst.mockResolvedValue({ id: "feito", type: "DONE" });
    expect(await concluirTarefaDaOrigem("t1", { handoffSectorId: "p1" }, { userId: "ana", motivo: "Concluída junto com a parte da transferência" })).toBe(true);
    expect(prisma.pipelineItem.findFirst.mock.calls[0][0].where).toEqual({ tenantId: "t1", handoffSectorId: "p1" });
    const dados = prisma.pipelineItem.update.mock.calls[0][0].data;
    expect(dados.stageId).toBe("feito");
    expect(dados.concludedAt).toBeInstanceOf(Date);
    expect(prisma.activity.create.mock.calls[0][0].data).toMatchObject({ pipelineItemId: "i1", userId: "ana", type: "COMPLETED" });
  });

  it("sem tarefa, ou já concluída: nada muda", async () => {
    prisma.pipelineItem.findFirst.mockResolvedValue(null);
    expect(await concluirTarefaDaOrigem("t1", { helpdeskTicketId: "h1" })).toBe(false);
    prisma.pipelineItem.findFirst.mockResolvedValue({ id: "i1", pipelineId: "q1", stage: { isTerminal: true } });
    expect(await concluirTarefaDaOrigem("t1", { helpdeskTicketId: "h1" })).toBe(false);
    expect(prisma.pipelineItem.update).not.toHaveBeenCalled();
  });

  it("o chamado resolvido conclui a tarefa; o aberto, não", async () => {
    prisma.aberturaAutomatica.findMany.mockResolvedValue([]);
    prisma.pipelineItem.findFirst.mockResolvedValue({ id: "i1", pipelineId: "q1", stage: { isTerminal: false } });
    prisma.pipelineStage.findFirst.mockResolvedValue({ id: "feito", type: "DONE" });
    prisma.helpdeskTicket.findFirst.mockResolvedValue({ number: 45, status: "EM_ANDAMENTO" });
    await sincronizarChamadoNoQuadro("t1", "h1", "bia");
    expect(prisma.pipelineItem.update).not.toHaveBeenCalled();
    prisma.helpdeskTicket.findFirst.mockResolvedValue({ number: 45, status: "RESOLVIDO" });
    await sincronizarChamadoNoQuadro("t1", "h1", "bia");
    expect(prisma.pipelineItem.update).toHaveBeenCalledTimes(1);
    expect(prisma.activity.create.mock.calls[0][0].data.content).toBe("Concluída junto com o chamado nº 45");
  });
});
