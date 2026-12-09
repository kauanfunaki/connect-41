import { describe, expect, it } from "vitest";
import type { LinhaDoEspelho, LocalDoEstoque } from "@/lib/integracoes/omie/estoque";
import {
  SEM_FAMILIA,
  abaDosLocais,
  abaDosProdutos,
  blocosDosProdutos,
  contarRecortes,
  familiasDosProdutos,
  filtrarProdutos,
  lerFiltrosDoEstoque,
  paramsDoEstoque,
  produtosDoRelatorio,
  resumirProdutos,
  resumoDosLocais,
} from "./produtosEEstoque";

// Produtos e estoque (09/12/2026, MEL-1291). Dados inventados.

const LOCAIS: LocalDoEstoque[] = [
  { id: "10", codigo: "01", descricao: "Depósito (simulado)", tipo: null, padrao: true, inativo: false },
  { id: "20", codigo: "02", descricao: "Loja (simulada)", tipo: null, padrao: false, inativo: false },
];

const linha = (l: Partial<LinhaDoEspelho> & { id: string; local: string }): LinhaDoEspelho => ({
  codigo: `P-${l.id}`,
  descricao: `Produto ${l.id}`,
  saldo: 10,
  reservado: null,
  fisico: null,
  cmc: 5,
  estoqueMinimo: null,
  pendente: null,
  unidade: "UN",
  familia: "Chapas",
  ...l,
});

const LINHAS: LinhaDoEspelho[] = [
  // Nos dois locais: soma o saldo e o mínimo; o CMC é a média pelos saldos.
  linha({ id: "1", local: "10", saldo: 10, cmc: 4, estoqueMinimo: 5 }),
  linha({ id: "1", local: "20", saldo: 30, cmc: 8, estoqueMinimo: 5 }),
  // Abaixo do mínimo.
  linha({ id: "2", local: "10", saldo: 2, cmc: 10, estoqueMinimo: 6, familia: "Tubos" }),
  // Negativo, sem valor.
  linha({ id: "3", local: "20", saldo: -3, cmc: 7, estoqueMinimo: 1, familia: null }),
  // Sem saldo.
  linha({ id: "4", local: "10", saldo: 0, cmc: 9 }),
];

describe("a posição por produto", () => {
  const todos = produtosDoRelatorio(LINHAS, LOCAIS, null);

  it("soma os locais, com o custo médio pelos saldos e o valor em centavos", () => {
    const p1 = todos.find((p) => p.id === "1")!;
    // CMC (10×4 + 30×8) / 40 = 7; valor 40 × 7 = 280.
    expect(p1).toMatchObject({ saldo: 40, estoqueMinimo: 10, cmc: 7, valorCentavos: 28000, situacao: "ok", locais: ["Depósito (simulado)", "Loja (simulada)"] });
    expect(todos.find((p) => p.id === "2")).toMatchObject({ situacao: "abaixo-do-minimo", valorCentavos: 2000 });
    expect(todos.find((p) => p.id === "3")).toMatchObject({ situacao: "negativo", valorCentavos: null });
    expect(todos.find((p) => p.id === "4")!.valorCentavos).toBeNull();
  });

  it("o filtro por local olha só as linhas dele", () => {
    const loja = produtosDoRelatorio(LINHAS, LOCAIS, "20");
    expect(loja.map((p) => p.id)).toEqual(["1", "3"]);
    expect(loja.find((p) => p.id === "1")).toMatchObject({ saldo: 30, cmc: 8, valorCentavos: 24000 });
  });

  it("os recortes e a família", () => {
    const ids = (f: Parameters<typeof filtrarProdutos>[1]) => filtrarProdutos(todos, f).map((p) => p.id);
    expect(ids({ recorte: null, familia: null })).toEqual(["1", "2", "3", "4"]);
    expect(ids({ recorte: "abaixo-do-minimo", familia: null })).toEqual(["2"]);
    expect(ids({ recorte: "negativo", familia: null })).toEqual(["3"]);
    expect(ids({ recorte: "com-saldo", familia: null })).toEqual(["1", "2"]);
    expect(ids({ recorte: "zerado", familia: null })).toEqual(["4"]);
    expect(ids({ recorte: null, familia: "Tubos" })).toEqual(["2"]);
    expect(ids({ recorte: null, familia: SEM_FAMILIA })).toEqual(["3"]);
    expect(contarRecortes(todos)).toEqual({ "abaixo-do-minimo": 1, negativo: 1, "com-saldo": 2, zerado: 1 });
    expect(familiasDosProdutos(todos).map((f) => [f.nome, f.n])).toEqual([
      ["Chapas", 2],
      ["Tubos", 1],
      ["Sem família", 1],
    ]);
  });

  it("os totais e o resumo por local", () => {
    expect(resumirProdutos(todos)).toEqual({ produtos: 4, comSaldo: 2, abaixoDoMinimo: 1, negativos: 1, valorCentavos: 30000 });
    expect(resumoDosLocais(LINHAS, LOCAIS)).toEqual([
      { id: "10", local: "Depósito (simulado)", produtos: 3, comSaldo: 2, abaixoDoMinimo: 1, valorCentavos: 4000 + 2000 },
      { id: "20", local: "Loja (simulada)", produtos: 2, comSaldo: 1, abaixoDoMinimo: 1, valorCentavos: 24000 },
    ]);
  });

  it("os filtros do endereço: local só da empresa; recorte e família conferidos", () => {
    expect(lerFiltrosDoEstoque({ local: "20", recorte: "negativo", familia: "Tubos" }, LOCAIS)).toEqual({ local: "20", recorte: "negativo", familia: "Tubos" });
    expect(lerFiltrosDoEstoque({ local: "99", recorte: "x", familia: "a\u0001" }, LOCAIS)).toEqual({ local: null, recorte: null, familia: null });
    expect(paramsDoEstoque({ local: "20", recorte: null, familia: null }, "e1").toString()).toBe("empresa=e1&local=20");
  });

  it("o Excel e o PDF", () => {
    const aba = abaDosProdutos(todos);
    expect(aba.colunas.map((c) => c.nome)).toEqual(["Código", "Descrição", "Família", "Unidade", "Locais", "Saldo", "Estoque mínimo", "Custo médio (CMC)", "Valor em estoque", "Situação"]);
    expect(aba.linhas[1]).toEqual(["P-2", "Produto 2", "Tubos", "UN", "Depósito (simulado)", 2, 6, 10, 2000, "Abaixo do mínimo"]);
    expect(abaDosLocais(resumoDosLocais(LINHAS, LOCAIS)).linhas).toHaveLength(2);
    expect(JSON.stringify(blocosDosProdutos(todos, resumirProdutos(todos), []))).toContain("Valor em estoque");
  });
});
