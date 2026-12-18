import { beforeEach, describe, expect, it, vi } from "vitest";

// A lista de DP › Colaboradores página a página (18/12/2026, MEL-1480): a
// busca, a situação, o contrato e a categoria vão ao `where` (valem para a
// empresa inteira, não só para a página), o banco conta e só a página vem.

const m = vi.hoisted(() => ({
  db: {
    person: { count: vi.fn(), findMany: vi.fn() },
    dp2Vinculo: { groupBy: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));

const { colaboradoresDaEmpresaPaginados, ondeDaLista, paginaDaUrl, sociosComProLabore, COLABORADORES_POR_PAGINA } = await import("./colaboradoresDaLista");

const ATIVA = { active: true, dismissalDate: null };
const INATIVA = { OR: [{ active: false }, { dismissalDate: { not: null } }] };
const EMPRESA = { tenantId: "t1", currentCompanyId: "e1", type: "COLABORADOR" };

beforeEach(() => {
  vi.clearAllMocks();
  m.db.person.count.mockResolvedValue(0);
  m.db.person.findMany.mockResolvedValue([]);
  m.db.dp2Vinculo.groupBy.mockResolvedValue([]);
});

describe("o where da lista", () => {
  it("ativos por padrão: cadastro ativo e sem desligamento", () => {
    const w = ondeDaLista("t1", "e1", { situacao: { kind: "ativos" }, busca: null });
    expect(w.lista).toEqual({ AND: [EMPRESA, {}, {}, {}, ATIVA] });
  });

  it("a busca, o contrato e a categoria entram no where; inativos inclui o desligado", () => {
    const w = ondeDaLista("t1", "e1", { situacao: { kind: "inativos" }, busca: "ana", contrato: "com", categoria: "101" });
    expect(w.lista).toEqual({
      AND: [EMPRESA, { OR: [{ name: { contains: "ana" } }] }, { dp2Vinculo: { isNot: null } }, { dp2Vinculo: { is: { categoria: "101" } } }, INATIVA],
    });
  });

  it("CPF com três dígitos ou mais procura também no CPF; sem contrato é o vínculo nulo; todos não filtra a situação", () => {
    const w = ondeDaLista("t1", "e1", { situacao: { kind: "todos" }, busca: "123", contrato: "sem" });
    expect(w.lista).toEqual({ AND: [EMPRESA, { OR: [{ name: { contains: "123" } }, { cpf: { contains: "123" } }] }, { dp2Vinculo: { is: null } }, {}, {}] });
  });
});

describe("a página e as contagens", () => {
  it("pede só a página (skip/take) e conta no banco, com os números do Filtros", async () => {
    // total, ativos, inativos, com contrato, sem contrato, na empresa, com contrato na empresa
    m.db.person.count
      .mockResolvedValueOnce(120)
      .mockResolvedValueOnce(120)
      .mockResolvedValueOnce(30)
      .mockResolvedValueOnce(100)
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(150)
      .mockResolvedValueOnce(125);
    m.db.dp2Vinculo.groupBy
      .mockResolvedValueOnce([
        { categoria: "723", _count: { _all: 2 } },
        { categoria: "101", _count: { _all: 123 } },
      ])
      .mockResolvedValueOnce([{ categoria: "101", _count: { _all: 99 } }]);
    m.db.person.findMany.mockResolvedValue([{ id: "p51" }]);

    const r = await colaboradoresDaEmpresaPaginados("t1", "e1", { situacao: { kind: "ativos" }, busca: "maria" }, 2);

    const pedido = m.db.person.findMany.mock.calls[0][0];
    expect(pedido.skip).toBe(COLABORADORES_POR_PAGINA);
    expect(pedido.take).toBe(COLABORADORES_POR_PAGINA);
    expect(pedido.where).toEqual({ AND: [EMPRESA, { OR: [{ name: { contains: "maria" } }] }, {}, {}, ATIVA] });
    // As abas de situação contam sobre o recorte sem a situação.
    expect(m.db.person.count.mock.calls[1][0].where).toEqual({ AND: [EMPRESA, { OR: [{ name: { contains: "maria" } }] }, {}, {}, ATIVA] });
    expect(m.db.person.count.mock.calls[2][0].where).toEqual({ AND: [EMPRESA, { OR: [{ name: { contains: "maria" } }] }, {}, {}, INATIVA] });
    // As categorias da empresa inteira, com o número do recorte; a que não está no recorte conta 0.
    expect(m.db.dp2Vinculo.groupBy.mock.calls[0][0].where).toEqual({ tenantId: "t1", person: { is: { AND: [EMPRESA] } } });
    expect(r).toMatchObject({
      linhas: [{ id: "p51" }],
      pagina: 2,
      paginas: 3,
      total: 120,
      ativos: 120,
      inativos: 30,
      contrato: { com: 100, sem: 20 },
      categorias: [
        { categoria: "101", n: 99 },
        { categoria: "723", n: 0 },
      ],
      naEmpresa: 150,
      comContratoNaEmpresa: 125,
    });
  });

  it("a página além do fim cai na última; sem ninguém, nem lê as linhas", async () => {
    m.db.person.count.mockResolvedValueOnce(51);
    await colaboradoresDaEmpresaPaginados("t1", "e1", { situacao: { kind: "ativos" }, busca: null }, 9);
    expect(m.db.person.findMany.mock.calls[0][0].skip).toBe(50);

    vi.clearAllMocks();
    m.db.person.count.mockResolvedValue(0);
    m.db.dp2Vinculo.groupBy.mockResolvedValue([]);
    const vazia = await colaboradoresDaEmpresaPaginados("t1", "e1", { situacao: { kind: "ativos" }, busca: null }, 1);
    expect(m.db.person.findMany).not.toHaveBeenCalled();
    expect(vazia).toMatchObject({ linhas: [], pagina: 1, paginas: 1, total: 0 });
  });
});

describe("o resto", () => {
  it("a página da URL: inteiro de 1 em diante, o resto é a primeira", () => {
    expect(paginaDaUrl("3")).toBe(3);
    expect(paginaDaUrl(undefined)).toBe(1);
    expect(paginaDaUrl("0")).toBe(1);
    expect(paginaDaUrl("abc")).toBe(1);
  });

  it("os sócios com pró-labore saem do banco, desligados inclusive", async () => {
    m.db.dp2Vinculo.findMany.mockResolvedValue([{ socioId: "s1" }, { socioId: "s2" }]);
    expect(await sociosComProLabore("t1", "e1")).toEqual(new Set(["s1", "s2"]));
    expect(m.db.dp2Vinculo.findMany.mock.calls[0][0].where).toEqual({ tenantId: "t1", socioId: { not: null }, person: { is: EMPRESA } });
  });
});
