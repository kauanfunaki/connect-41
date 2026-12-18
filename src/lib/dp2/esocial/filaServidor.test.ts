import { beforeEach, describe, expect, it, vi } from "vitest";

// A fila do eSocial do DP página a página (18/12/2026, MEL-1480): o tipo, a
// pessoa e a situação vão ao `where` — o evento mais antigo que os 300 de
// antes aparece filtrando —, o banco conta e só a página vem.

const m = vi.hoisted(() => ({
  db: {
    dp2EventoEsocial: { count: vi.fn(), groupBy: vi.fn(), findMany: vi.fn() },
    person: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));

const { filaDoEsocial, ondeDaFila, resumoDoEsocial, admissoesNoEsocial, EVENTOS_POR_PAGINA } = await import("./filaServidor");

beforeEach(() => {
  vi.clearAllMocks();
  m.db.dp2EventoEsocial.count.mockResolvedValue(0);
  m.db.dp2EventoEsocial.groupBy.mockResolvedValue([]);
  m.db.dp2EventoEsocial.findMany.mockResolvedValue([]);
  m.db.person.findMany.mockResolvedValue([]);
});

describe("o where da fila", () => {
  it("sem filtro, os eventos da empresa; com filtro, o tipo, a pessoa e as situações do cartão", () => {
    expect(ondeDaFila("t1", "e1", {})).toEqual({ tenantId: "t1", companyId: "e1" });
    expect(ondeDaFila("t1", "e1", { tipo: "S-2230", personId: "p1", situacoes: ["ENVIADO", "ACEITO"] })).toEqual({
      tenantId: "t1",
      companyId: "e1",
      tipo: "S-2230",
      personId: "p1",
      situacao: { in: ["ENVIADO", "ACEITO"] },
    });
    // Os cartões contam sem a situação escolhida.
    expect(ondeDaFila("t1", "e1", { tipo: "S-1200", situacoes: ["PRONTO"] }, false)).toEqual({ tenantId: "t1", companyId: "e1", tipo: "S-1200" });
  });
});

describe("a página da fila", () => {
  it("pede só a página com os filtros no where, conta no banco e dá o nome do alvo fora da página", async () => {
    m.db.dp2EventoEsocial.count.mockResolvedValue(130);
    m.db.dp2EventoEsocial.groupBy
      .mockResolvedValueOnce([
        { situacao: "PRONTO", _count: { _all: 3 } },
        { situacao: "ACEITO", _count: { _all: 127 } },
      ])
      .mockResolvedValueOnce([{ tipo: "S-1200", _count: { _all: 130 } }])
      .mockResolvedValueOnce([{ personId: "p1", _count: { _all: 130 } }]);
    m.db.dp2EventoEsocial.findMany
      .mockResolvedValueOnce([{ id: "ev1", alvoId: "ev0", tipo: "S-1200" }])
      .mockResolvedValueOnce([{ id: "ev0", tipo: "S-1200", referencia: "11/2026", person: { name: "Pessoa Um" } }]);
    m.db.person.findMany.mockResolvedValue([{ id: "p1", name: "Pessoa Um" }]);

    const r = await filaDoEsocial("t1", "e1", { tipo: "S-1200", personId: "p1", situacoes: ["ACEITO"] }, 3);

    const pedido = m.db.dp2EventoEsocial.findMany.mock.calls[0][0];
    expect(pedido.where).toEqual({ tenantId: "t1", companyId: "e1", tipo: "S-1200", personId: "p1", situacao: { in: ["ACEITO"] } });
    expect(pedido.skip).toBe(2 * EVENTOS_POR_PAGINA);
    expect(pedido.take).toBe(EVENTOS_POR_PAGINA);
    expect(m.db.dp2EventoEsocial.findMany.mock.calls[1][0].where).toEqual({ tenantId: "t1", companyId: "e1", id: { in: ["ev0"] } });
    expect(r.total).toBe(130);
    expect(r.pagina).toBe(3);
    expect(r.paginas).toBe(3);
    expect(r.porSituacao.get("PRONTO")).toBe(3);
    expect(r.porTipo.get("S-1200")).toBe(130);
    expect(r.porPessoa.get("p1")).toEqual({ nome: "Pessoa Um", n: 130 });
    expect(r.alvos).toHaveLength(1);
  });

  it("a pessoa pedida pela ficha entra nas opções mesmo sem evento; sem evento, não lê linhas", async () => {
    m.db.person.findMany.mockResolvedValue([{ id: "p9", name: "Pessoa Nove" }]);
    const r = await filaDoEsocial("t1", "e1", { personId: "p9" }, 1);
    expect(r.porPessoa.get("p9")).toEqual({ nome: "Pessoa Nove", n: 0 });
    expect(m.db.dp2EventoEsocial.findMany).not.toHaveBeenCalled();
    expect(r).toMatchObject({ linhas: [], pagina: 1, paginas: 1, total: 0 });
  });
});

describe("o resto da tela", () => {
  it("os prontos por grupo e o S-1000 aceito vêm do banco, não da fila", async () => {
    m.db.dp2EventoEsocial.count.mockResolvedValueOnce(900).mockResolvedValueOnce(1);
    m.db.dp2EventoEsocial.groupBy.mockResolvedValueOnce([
      { tipo: "S-1000", _count: { _all: 1 } },
      { tipo: "S-1200", _count: { _all: 40 } },
      { tipo: "S-2200", _count: { _all: 2 } },
    ]);
    const r = await resumoDoEsocial("t1", "e1");
    expect(r.total).toBe(900);
    expect(r.s1000Aceito).toBe(true);
    expect(r.prontos).toEqual({ "1": 1, "2": 2, "3": 40 });
    // O que bloqueia vem de todo evento com pendência; o que é para conferir, dos 300 recentes.
    expect(m.db.dp2EventoEsocial.findMany.mock.calls[0][0].where).toEqual({ tenantId: "t1", companyId: "e1", situacao: "PENDENCIA" });
    expect(m.db.dp2EventoEsocial.findMany.mock.calls[1][0].take).toBe(300);
  });

  it("a admissão no eSocial: a situação mais recente do S-2200/S-2300 de cada pessoa", async () => {
    m.db.dp2EventoEsocial.findMany.mockResolvedValue([
      { personId: "p1", situacao: "ACEITO" },
      { personId: "p1", situacao: "REJEITADO" },
      { personId: "p2", situacao: "PRONTO" },
    ]);
    expect(await admissoesNoEsocial("t1", "e1", ["p1", "p2"])).toEqual(
      new Map([
        ["p1", "ACEITO"],
        ["p2", "PRONTO"],
      ])
    );
    expect(await admissoesNoEsocial("t1", "e1", [])).toEqual(new Map());
  });
});
