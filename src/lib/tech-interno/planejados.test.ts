import { describe, expect, it, vi } from "vitest";

// O servidor importa o banco e a integração do GitHub; aqui só a regra do where.
vi.mock("@/lib/prisma", () => ({ getPrisma: vi.fn() }));
vi.mock("@/lib/github/store", () => ({ getConnection: vi.fn() }));
vi.mock("@/lib/github/sync", () => ({ validToken: vi.fn(), withGithubLease: vi.fn() }));

import { lerFiltros } from "./regras";
import { whereDosItens } from "./servidor";
import { montarResumo, intervaloDoResumo, resumoPorSistema, type ItemParaResumo } from "./resumo";
import { CHAVES_DO_FILTRO_SALVO } from "./filtrosSalvos";

// 04/12/2026, MEL-1051: a coluna Planejados do Resumo leva à lista com o filtro
// "planejado" — pendentes que entraram ou vencem no período, a mesma regra do
// `montarResumo` —, e o gráfico por sistema soma as quatro listas.
describe("filtro dos planejados de um período", () => {
  it("lê o período no formato do Concluído em e ignora o inválido", () => {
    expect(lerFiltros({ planejado: "2026-11-30_2026-12-06" }).planned).toBe("2026-11-30_2026-12-06");
    expect(lerFiltros({ planejado: "2026-12-06_2026-11-30" }).planned).toBeUndefined();
    expect(lerFiltros({}).planned).toBeUndefined();
    expect(CHAVES_DO_FILTRO_SALVO.at(-1)).toBe("planejado");
  });

  it("pendentes que entraram no período ou vencem nele, junto com o atrasado", () => {
    const where = whereDosItens("t", "u", lerFiltros({ planejado: "2026-11-30_2026-12-06", atrasados: "1" }));
    expect(where.AND).toEqual([
      { status: { in: ["PENDING", "IN_PROGRESS", "VALIDATION"] } },
      { status: "PENDING" },
      { OR: [
        { createdAt: { gte: new Date("2026-11-30T03:00:00.000Z"), lt: new Date("2026-12-07T03:00:00.000Z") } },
        { dueDate: { gte: new Date("2026-11-30T00:00:00Z"), lte: new Date("2026-12-06T00:00:00Z") } },
      ] },
    ]);
    expect(where.dueDate).toEqual({ lt: expect.any(Date) });
  });

  it("sem os dois filtros, sem AND", () => {
    expect(whereDosItens("t", "u", lerFiltros({})).AND).toBeUndefined();
  });
});

describe("resumoPorSistema", () => {
  const intervalo = intervaloDoResumo("semana", "2026-11-06");
  const item = (id: string, status: ItemParaResumo["status"], systemName: string | null, systemKey: string | null, extra: Partial<ItemParaResumo> = {}): ItemParaResumo => ({
    id, number: 1, title: `Item ${id}`, type: "BUG", status, priority: 1, systemName, systemKey, assigneeName: null, dueDate: null, prUrl: null, createdAt: new Date("2026-11-03T12:00:00Z"), ...extra,
  });

  it("agrupa as quatro listas pelo sistema, do maior para o menor", () => {
    const itens = [
      item("a", "DONE", "Connect", "site:1"), item("b", "IN_PROGRESS", "Connect", "site:1"), item("c", "PENDING", "Connect", "site:1"),
      item("d", "CANCELED", "Hub", "app:2"), item("e", "PENDING", "Sem sistema", "NONE"),
    ];
    const mudancas = [
      { itemId: "a", createdAt: new Date("2026-11-04T13:00:00Z"), changes: [{ field: "Situação", before: "Em validação", after: "Concluído" }] },
      { itemId: "d", createdAt: new Date("2026-11-04T13:00:00Z"), changes: [{ field: "Situação", before: "Pendente", after: "Cancelado" }] },
    ];
    expect(resumoPorSistema(montarResumo(itens, mudancas, intervalo))).toEqual([
      { chave: "site:1", nome: "Connect", concluidos: 1, emAndamento: 1, planejados: 1, cancelados: 0, total: 3 },
      { chave: "app:2", nome: "Hub", concluidos: 0, emAndamento: 0, planejados: 0, cancelados: 1, total: 1 },
      { chave: "NONE", nome: "Sem sistema", concluidos: 0, emAndamento: 0, planejados: 1, cancelados: 0, total: 1 },
    ]);
  });
});
