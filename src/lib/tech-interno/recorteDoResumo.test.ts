import { describe, expect, it, vi } from "vitest";

// O servidor importa o banco e a integração do GitHub; aqui só a regra do where.
vi.mock("@/lib/prisma", () => ({ getPrisma: vi.fn() }));
vi.mock("@/lib/github/store", () => ({ getConnection: vi.fn() }));
vi.mock("@/lib/github/sync", () => ({ validToken: vi.fn(), withGithubLease: vi.fn() }));

import type { Prisma } from "@/generated/prisma/client";
import { ROTA_TECH_INTERNO, SITUACOES, filtrosDaLista, intervaloDeConclusao } from "./regras";
import { whereDosItens } from "./servidor";
import { canceladosNoIntervalo, enderecoDoRecorte, intervaloDoResumo, montarResumo, type ItemParaResumo } from "./resumo";
import type { MudancaParaEntregas } from "./entregas";
import { CHAVES_DO_FILTRO_SALVO } from "./filtrosSalvos";

// BUG-1301 (10/12/2026): os links do Resumo abrem a lista com a situação, o
// período e a pessoa do Resumo, e a lista conta o mesmo que a coluna.

type ItemDoBanco = ItemParaResumo & { tenantId: string; assigneeId: string | null };

/** Um avaliador mínimo do where da lista, só com o que o recorte usa. */
function atende(item: ItemDoBanco, where: Prisma.TechInternalItemWhereInput): boolean {
  for (const [chave, valor] of Object.entries(where) as [string, unknown][]) {
    if (valor === undefined) continue;
    if (chave === "AND") { if (!(valor as Prisma.TechInternalItemWhereInput[]).every((w) => atende(item, w))) return false; continue; }
    const atual = (item as unknown as Record<string, unknown>)[chave];
    if (valor && typeof valor === "object" && "in" in valor) { if (!((valor as { in: unknown[] }).in).includes(atual)) return false; continue; }
    if (typeof valor === "object" && valor !== null) throw new Error(`Condição não prevista no teste: ${chave}`);
    if (atual !== valor) return false;
  }
  return true;
}

/** O que a lista faz com o endereço: lê os filtros, acha os cancelados no histórico e conta. */
function contarNaLista(href: string, itens: ItemDoBanco[], mudancas: MudancaParaEntregas[], userId = "eu") {
  const params = Object.fromEntries(new URL(href, "http://x").searchParams);
  const filtros = filtrosDaLista(params);
  const periodo = filtros.canceled ? intervaloDeConclusao(filtros.canceled) : null;
  // Como `idsCanceladosDoFiltro`: o histórico a partir do início, dos itens cancelados agora.
  const cancelados = periodo
    ? canceladosNoIntervalo(mudancas.filter((m) => m.createdAt >= periodo.inicio && itens.find((i) => i.id === m.itemId)?.status === "CANCELED"), periodo)
    : undefined;
  const where = whereDosItens("t1", userId, filtros, cancelados);
  return itens.filter((i) => atende(i, where)).length;
}

const intervalo = intervaloDoResumo("semana", "2026-12-09"); // 07/12 a 13/12
const recorte = { pessoaId: "ana", primeiroDia: intervalo.primeiroDia, ultimoDia: intervalo.ultimoDia };
const item = (id: string, status: ItemParaResumo["status"], assigneeId: string | null): ItemDoBanco => ({
  id, number: 1, title: `Item ${id}`, type: "BUG", status, priority: 1, systemName: null, systemKey: null, assigneeName: assigneeId, dueDate: null, prUrl: null,
  createdAt: new Date("2026-11-01T12:00:00Z"), tenantId: "t1", assigneeId,
});
const para = (itemId: string, quando: string, depois: string, antes = "Pendente"): MudancaParaEntregas => ({
  itemId, createdAt: new Date(quando), changes: [{ field: "Situação", before: antes, after: depois }],
});

describe("links do Resumo para a lista", () => {
  it("cancelados levam a situação, o período e a pessoa; a lista lê os três", () => {
    const href = enderecoDoRecorte("cancelados", recorte);
    const q = new URL(href, "http://x").searchParams;
    expect(href.startsWith(`${ROTA_TECH_INTERNO}?`)).toBe(true);
    expect(Object.fromEntries(q)).toEqual({ responsavel: "ana", situacao: "CANCELED", cancelado: "2026-12-07_2026-12-13" });
    expect(filtrosDaLista(Object.fromEntries(q))).toMatchObject({ status: "CANCELED", canceled: "2026-12-07_2026-12-13", assignee: "ana", view: "lista" });
    expect(CHAVES_DO_FILTRO_SALVO).toContain("cancelado");
  });

  it("em andamento abre a lista (não o Kanban) com Em andamento e Em validação", () => {
    const q = new URL(enderecoDoRecorte("emAndamento", { ...recorte, pessoaId: null, sistema: "site:1" }), "http://x").searchParams;
    expect(q.get("visao")).toBeNull();
    expect(Object.fromEntries(q)).toEqual({ responsavel: "todos", situacao: "EM_CURSO", sistema: "site:1" });
    const filtros = filtrosDaLista(Object.fromEntries(q));
    expect(filtros.view).toBe("lista");
    expect(whereDosItens("t1", "eu", filtros).status).toEqual({ in: ["IN_PROGRESS", "VALIDATION"] });
  });

  it("concluídos e planejados continuam com o período e a pessoa", () => {
    expect(enderecoDoRecorte("concluidos", recorte)).toBe(`${ROTA_TECH_INTERNO}?responsavel=ana&concluido=2026-12-07_2026-12-13`);
    expect(enderecoDoRecorte("planejados", recorte)).toBe(`${ROTA_TECH_INTERNO}?responsavel=ana&planejado=2026-12-07_2026-12-13`);
  });

  it("o filtro dos cancelados sem ids não traz nada, e não cai no padrão Em aberto", () => {
    const where = whereDosItens("t1", "eu", filtrosDaLista({ responsavel: "todos", cancelado: "2026-12-07_2026-12-13" }), []);
    expect(where.status).toBeUndefined();
    expect(where.AND).toEqual([{ status: "CANCELED" }, { id: { in: [] } }]);
  });
});

describe("a lista conta o mesmo que o Resumo", () => {
  const itens: ItemDoBanco[] = [
    item("a", "CANCELED", "ana"), // cancelado na semana
    item("b", "CANCELED", "ana"), // cancelado na semana, reaberto e cancelado de novo nela
    item("c", "CANCELED", "ana"), // cancelado na semana anterior e editado nesta
    item("d", "CANCELED", "ana"), // cancelado na semana seguinte
    item("e", "CANCELED", "beto"), // de outra pessoa
    item("f", "PENDING", "ana"), // cancelado na semana e reaberto
    item("g", "IN_PROGRESS", "ana"), item("h", "VALIDATION", "ana"), item("i", "IN_PROGRESS", "beto"), item("j", "DONE", "ana"),
  ];
  const mudancas: MudancaParaEntregas[] = [
    para("a", "2026-12-08T15:00:00Z", SITUACOES.CANCELED),
    para("b", "2026-12-07T04:00:00Z", SITUACOES.CANCELED), para("b", "2026-12-08T10:00:00Z", SITUACOES.PENDING, SITUACOES.CANCELED), para("b", "2026-12-13T23:00:00Z", SITUACOES.CANCELED),
    para("c", "2026-12-03T12:00:00Z", SITUACOES.CANCELED), { itemId: "c", createdAt: new Date("2026-12-09T12:00:00Z"), changes: [{ field: "Título", before: "x", after: "y" }] },
    para("d", "2026-12-14T04:00:00Z", SITUACOES.CANCELED),
    para("e", "2026-12-09T12:00:00Z", SITUACOES.CANCELED),
    para("f", "2026-12-08T12:00:00Z", SITUACOES.CANCELED), para("f", "2026-12-09T12:00:00Z", SITUACOES.PENDING, SITUACOES.CANCELED),
  ];

  it("cancelados: só os do período e da pessoa (o bug abria todos os cancelados)", () => {
    const resumo = montarResumo(itens.filter((i) => i.assigneeId === "ana"), mudancas, intervalo);
    expect(resumo.cancelados.map((i) => i.id).sort()).toEqual(["a", "b"]);
    expect(contarNaLista(enderecoDoRecorte("cancelados", recorte), itens, mudancas)).toBe(resumo.cancelados.length);
    // Antes (só ?situacao=CANCELED&responsavel=ana): os quatro cancelados da Ana.
    expect(contarNaLista(`${ROTA_TECH_INTERNO}?responsavel=ana&situacao=CANCELED`, itens, mudancas)).toBe(4);
  });

  it("cancelados de todas as pessoas", () => {
    const resumo = montarResumo(itens, mudancas, intervalo);
    expect(contarNaLista(enderecoDoRecorte("cancelados", { ...recorte, pessoaId: null }), itens, mudancas)).toBe(resumo.cancelados.length);
    expect(resumo.cancelados).toHaveLength(3);
  });

  it("em andamento: Em andamento e Em validação da pessoa", () => {
    const resumo = montarResumo(itens.filter((i) => i.assigneeId === "ana"), mudancas, intervalo);
    expect(contarNaLista(enderecoDoRecorte("emAndamento", recorte), itens, mudancas)).toBe(resumo.emAndamento.length);
    expect(resumo.emAndamento).toHaveLength(2);
  });
});
