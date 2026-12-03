import { describe, expect, it } from "vitest";
import { abaixoDoMinimo, dataParaOOmie, filtrarEstoque, lerItemDoEstoque, lerPaginaDoEstoque, paginar, type ItemDoEstoque } from "./estoque";

// Respostas fictícias, no formato da documentação pública do ListarPosEstoque.
const produto = (extra: object = {}) => ({
  nCodProd: 7100000001,
  cCodInt: "",
  cCodigo: "PRD-001",
  cDescricao: "Caneca de cerâmica azul",
  nPrecoUnitario: 39.9,
  nSaldo: 12,
  nCMC: 14.35,
  nPendente: 2,
  estoque_minimo: 20,
  codigo_local_estoque: 1,
  reservado: 3,
  fisico: 15,
  ...extra,
});

describe("posição de estoque do Omie", () => {
  it("lê o item com os números da documentação", () => {
    expect(lerItemDoEstoque(produto())).toEqual({
      id: "7100000001",
      codigo: "PRD-001",
      descricao: "Caneca de cerâmica azul",
      saldo: 12,
      reservado: 3,
      fisico: 15,
      cmc: 14.35,
      estoqueMinimo: 20,
      pendente: 2,
    });
  });

  it("número que falta vira nulo; sem código nem descrição, o item sai", () => {
    const i = lerItemDoEstoque(produto({ nSaldo: undefined, nCMC: "", reservado: "1,5" }))!;
    expect(i.saldo).toBeNull();
    expect(i.cmc).toBeNull();
    expect(i.reservado).toBe(1.5);
    expect(lerItemDoEstoque(produto({ cCodigo: "", cDescricao: "" }))).toBeNull();
    expect(lerItemDoEstoque(produto({ cCodigo: "", cCodInt: "INT-9" }))!.codigo).toBe("INT-9");
  });

  it("lê a página: itens, páginas, registros e a data da posição", () => {
    const p = lerPaginaDoEstoque({ nPagina: 1, nTotPaginas: 4, nRegistros: 2, nTotRegistros: 1800, dDataPosicao: "03/12/2026", produtos: [produto(), produto({ cCodigo: "PRD-002" })] });
    expect(p.itens).toHaveLength(2);
    expect(p.totalDePaginas).toBe(4);
    expect(p.totalDeRegistros).toBe(1800);
    expect(p.dataDaPosicao).toBe("2026-12-03");
    expect(lerPaginaDoEstoque({})).toEqual({ itens: [], totalDePaginas: 1, totalDeRegistros: null, dataDaPosicao: null });
  });

  it("busca por código ou descrição, sem acento nem caixa, com todas as palavras", () => {
    const itens = [lerItemDoEstoque(produto())!, lerItemDoEstoque(produto({ cCodigo: "PRD-002", cDescricao: "Prato fundo" }))!];
    expect(filtrarEstoque(itens, "CERAMICA").map((i) => i.codigo)).toEqual(["PRD-001"]);
    expect(filtrarEstoque(itens, "prd-002").map((i) => i.codigo)).toEqual(["PRD-002"]);
    expect(filtrarEstoque(itens, "caneca prato")).toEqual([]);
    expect(filtrarEstoque(itens, "  ")).toHaveLength(2);
  });

  it("abaixo do mínimo só com mínimo maior que zero e saldo conhecido", () => {
    expect(abaixoDoMinimo({ saldo: 12, estoqueMinimo: 20 })).toBe(true);
    expect(abaixoDoMinimo({ saldo: 20, estoqueMinimo: 20 })).toBe(false);
    expect(abaixoDoMinimo({ saldo: -1, estoqueMinimo: 0 })).toBe(false);
    expect(abaixoDoMinimo({ saldo: null, estoqueMinimo: 5 })).toBe(false);
  });

  it("pagina presa entre a primeira e a última", () => {
    const itens = Array.from({ length: 120 }, (_, i) => i) as unknown as ItemDoEstoque[];
    expect(paginar(itens, 1, 50)).toMatchObject({ pagina: 1, totalDePaginas: 3 });
    expect(paginar(itens, 3, 50).itens).toHaveLength(20);
    expect(paginar(itens, 99, 50).pagina).toBe(3);
    expect(paginar(itens, Number.NaN, 50).pagina).toBe(1);
    expect(paginar([], 2, 50)).toEqual({ itens: [], pagina: 1, totalDePaginas: 1 });
  });

  it("a data no formato do Omie", () => {
    expect(dataParaOOmie("2026-12-03")).toBe("03/12/2026");
  });
});
