import { describe, expect, it } from "vitest";
import type { ItemDoRecebimento, Recebimento } from "@/lib/integracoes/omie/recebimentos";
import {
  MAXIMO_DE_ABAS_POR_CATEGORIA,
  SEM_CATEGORIA,
  abaDoQuadroDasCompras,
  abaDosItens,
  abasPorCategoria,
  blocosDasCompras,
  categoriasDasCompras,
  diasDoPeriodo,
  filtrarCompras,
  itensDeCompra,
  lerFiltrosDasCompras,
  nomeDaAba,
  ordenarCompras,
  paramsDasCompras,
  resumirCompras,
  tabelaDasCompras,
} from "./comprasPorCategoria";

// O relatório "Compras por categoria" (08/12/2026, módulo 5 do plano do BPO,
// FUN-1230). Dados inventados.

const item = (extra: Partial<ItemDoRecebimento> = {}): ItemDoRecebimento => ({
  id: "1",
  sequencia: 1,
  produtoId: "P1",
  codigo: "CH-3MM",
  descricao: "Chapa de aço 3 mm",
  ncm: null,
  cfop: "5102",
  cfopDeEntrada: "1102",
  unidade: "UN",
  quantidade: 10,
  precoUnitario: 25,
  valor: 250,
  categoria: "2.04.01",
  pedidoId: null,
  pedidoNumero: null,
  ignorado: false,
  ...extra,
});

const nota = (extra: Partial<Recebimento> = {}): Recebimento => ({
  id: "N1",
  etapa: "80",
  situacao: "concluido",
  fornecedorId: "F1",
  fornecedor: "Aços Exemplo (simulado)",
  documento: null,
  chave: null,
  numero: "100",
  serie: "1",
  modelo: "55",
  emissao: "2026-10-03",
  valor: 250,
  totalDosProdutos: 250,
  natureza: null,
  categoria: "2.04.01",
  registro: null,
  incluidaEm: null,
  recebidaEm: null,
  parcelas: [],
  itens: [item()],
  itensVieram: true,
  ...extra,
});

const NOMES = new Map([
  ["2.04.01", "Compra de matéria-prima - aço"],
  ["2.04.02", "Compra de matéria-prima - tinta"],
]);

const notas: Recebimento[] = [
  nota(),
  nota({
    id: "N2",
    numero: "200",
    fornecedor: "Tintas Modelo (simulado)",
    emissao: "2026-11-20",
    categoria: "2.04.02",
    itens: [
      item({ id: "1", codigo: "TN", descricao: "Tinta preta", valor: 1500, quantidade: 5, precoUnitario: 300, categoria: null }),
      item({ id: "2", codigo: "TH", descricao: "Thinner", valor: null, quantidade: 4, precoUnitario: 12.5, categoria: "9.99" }),
      item({ id: "3", codigo: "FR", descricao: "Frete no item", valor: 80, ignorado: true }),
    ],
  }),
  nota({ id: "N3", numero: "300", emissao: "2026-11-02", categoria: null, itens: [item({ id: "1", descricao: "Lixa", valor: 40, categoria: null })] }),
  // Fora: a conferir, cancelada e sem emissão.
  nota({ id: "N4", situacao: "a-conferir", emissao: "2026-11-25" }),
  nota({ id: "N5", situacao: "cancelado", emissao: "2026-11-25" }),
  nota({ id: "N6", emissao: null }),
];

describe("os itens de compra", () => {
  const itens = itensDeCompra(notas, NOMES);

  it("só as notas concluídas com emissão, sem o item ignorado", () => {
    expect(itens.map((i) => i.chave)).toEqual(["N1:1", "N2:1", "N2:2", "N3:1"]);
  });

  it("a categoria do item, senão a da compra, senão sem categoria; o nome pelo cadastro ou o código", () => {
    expect(itens.map((i) => [i.categoriaCodigo, i.categoria])).toEqual([
      ["2.04.01", "Compra de matéria-prima - aço"],
      ["2.04.02", "Compra de matéria-prima - tinta"],
      ["9.99", "9.99"],
      [null, "Sem categoria"],
    ]);
  });

  it("o valor é o total do item; sem ele, a quantidade vezes o preço", () => {
    expect(itens.map((i) => i.centavos)).toEqual([25000, 150000, 5000, 4000]);
    expect(itens[1]).toMatchObject({ nota: "200/1", mes: "2026-11", emissao: "2026-11-20", fornecedor: "Tintas Modelo (simulado)" });
  });
});

describe("os filtros", () => {
  it("sem período, este ano em dias; o endereço antigo por mês abre os meses inteiros; categoria só com caracteres de código (MEL-1291)", () => {
    expect(lerFiltrosDasCompras({}, "2026-12-08")).toEqual({ de: "2026-01-01", ate: "2026-12-31", categoria: null });
    expect(lerFiltrosDasCompras({ de: "2026-11", ate: "2026-03", categoria: "2.04.01" }, "2026-12-08")).toEqual({ de: "2026-03-01", ate: "2026-11-30", categoria: "2.04.01" });
    expect(lerFiltrosDasCompras({ de: "2025-05" }, "2026-12-08")).toEqual({ de: "2025-05-01", ate: "2025-05-31", categoria: null });
    expect(lerFiltrosDasCompras({ ate: "2024-02", categoria: "x' or 1" }, "2026-12-08")).toEqual({ de: "2024-02-01", ate: "2024-02-29", categoria: null });
    expect(lerFiltrosDasCompras({ de: "2026-11-15", ate: "2026-11-20" }, "2026-12-08")).toEqual({ de: "2026-11-15", ate: "2026-11-20", categoria: null });
    expect(paramsDasCompras({ de: "2026-01-01", ate: "2026-12-31", categoria: SEM_CATEGORIA }, "e1").toString()).toBe("empresa=e1&categoria=sem&de=2026-01-01&ate=2026-12-31");
    expect(diasDoPeriodo({ de: "2026-01-01", ate: "2026-02-28" })).toEqual({ deKey: "2026-01-01", ateKey: "2026-02-28" });
  });

  it("o recorte pelo dia da emissão e por categoria (e o sem categoria)", () => {
    const itens = itensDeCompra(notas, NOMES);
    expect(filtrarCompras(itens, { de: "2026-11-01", ate: "2026-11-30", categoria: null }).map((i) => i.chave)).toEqual(["N2:1", "N2:2", "N3:1"]);
    expect(filtrarCompras(itens, { de: "2026-01-01", ate: "2026-12-31", categoria: "2.04.01" }).map((i) => i.chave)).toEqual(["N1:1"]);
    expect(filtrarCompras(itens, { de: "2026-01-01", ate: "2026-12-31", categoria: SEM_CATEGORIA }).map((i) => i.chave)).toEqual(["N3:1"]);
    // Por dia: só a nota de 20/11.
    expect(filtrarCompras(itens, { de: "2026-11-20", ate: "2026-11-20", categoria: null }).map((i) => i.chave)).toEqual(["N2:1", "N2:2"]);
  });

  it("a ordem do modelo: emissão, fornecedor, nota e item", () => {
    expect(ordenarCompras(itensDeCompra(notas, NOMES)).map((i) => i.chave)).toEqual(["N1:1", "N3:1", "N2:1", "N2:2"]);
  });
});

describe("o resumo e as exportações", () => {
  const itens = ordenarCompras(itensDeCompra(notas, NOMES));
  const r = resumirCompras(itens);

  it("o quadro categoria × mês, da categoria que mais comprou para a que menos, com os totais", () => {
    expect(r.total).toEqual({ centavos: 184000, itens: 4, notas: 3, fornecedores: 2 });
    expect(r.meses).toEqual(["2026-10", "2026-11"]);
    expect(r.porCategoria.map((c) => [c.categoria, c.valores, c.centavos])).toEqual([
      ["Compra de matéria-prima - tinta", [0, 150000], 150000],
      ["Compra de matéria-prima - aço", [25000, 0], 25000],
      ["9.99", [0, 5000], 5000],
      ["Sem categoria", [0, 4000], 4000],
    ]);
    expect(r.totalPorMes).toEqual([25000, 159000]);
    expect(r.totalPorMes.reduce((a, b) => a + b, 0)).toBe(r.total.centavos);
  });

  it("as categorias do Filtros, com o sem categoria por último", () => {
    expect(categoriasDasCompras(itens).map((c) => [c.codigo, c.n])).toEqual([
      ["9.99", 1],
      ["2.04.01", 1],
      ["2.04.02", 1],
      [null, 1],
    ]);
  });

  it("o Excel: os itens, o quadro e uma aba por categoria com nome válido", () => {
    const aba = abaDosItens(itens);
    expect(aba.colunas.map((c) => c.nome)).toEqual([
      "Data de emissão",
      "Nota fiscal",
      "Fornecedor",
      "Código do produto",
      "Descrição do produto",
      "Categoria",
      "Quantidade",
      "Unidade",
      "Valor unitário",
      "Total do item",
    ]);
    expect(aba.linhas[0]).toEqual(["2026-10-03", "100/1", "Aços Exemplo (simulado)", "CH-3MM", "Chapa de aço 3 mm", "Compra de matéria-prima - aço", 10, "UN", 25, 25000]);
    const quadro = abaDoQuadroDasCompras(r);
    expect(quadro.colunas).toHaveLength(5);
    expect([quadro.colunas[0]!.nome, quadro.colunas[1]!.nome, quadro.colunas[4]!.nome]).toEqual(["Categoria", "Itens", "Total"]);
    expect(quadro.colunas.slice(2, 4).map((c) => c.tipo)).toEqual(["reais", "reais"]);
    expect(quadro.linhas[0]).toEqual(["Compra de matéria-prima - tinta", 1, 0, 150000, 150000]);
    const porCategoria = abasPorCategoria(itens, r);
    expect(porCategoria.map((a) => a.aba)).toEqual(["Compra de matéria-prima - tinta", "Compra de matéria-prima - aço", "9.99", "Sem categoria"]);
    expect(porCategoria.every((a) => a.aba.length <= 31)).toBe(true);
    expect(porCategoria.map((a) => a.linhas.length)).toEqual([1, 1, 1, 1]);
    expect(tabelaDasCompras(itens).linhas).toHaveLength(4);
  });

  it("uma categoria só ou categorias demais: sem as abas por categoria", () => {
    expect(abasPorCategoria(itens.slice(0, 1), resumirCompras(itens.slice(0, 1)))).toEqual([]);
    const muitas = Array.from({ length: MAXIMO_DE_ABAS_POR_CATEGORIA + 1 }, (_, n) => ({ ...itens[0]!, chave: `x${n}`, categoriaCodigo: `c${n}`, categoria: `Categoria ${n}` }));
    expect(abasPorCategoria(muitas, resumirCompras(muitas))).toEqual([]);
  });

  it("o nome da aba: sem os caracteres que o Excel recusa, até 31, sem repetir", () => {
    const usados = new Set<string>();
    expect(nomeDaAba("Compra de matéria-prima / aço [carbono]", usados)).toBe("Compra de matéria-prima aço car");
    expect(nomeDaAba("Compra de matéria-prima / aço [carbono]", usados)).toBe("Compra de matéria-prima aço (2)");
    expect(nomeDaAba("Itens", usados)).toBe("Itens (2)");
    expect(nomeDaAba("   ", usados)).toBe("Sem categoria");
  });

  it("o PDF: o quadro e os itens com o total geral", () => {
    const blocos = blocosDasCompras(itens, r, [["Empresa", "Empresa de teste"]]);
    const tabelas = blocos.filter((b) => b.tipo === "tabela");
    expect(tabelas).toHaveLength(2);
    for (const t of tabelas) {
      const ultima = t.tipo === "tabela" ? t.linhas.at(-1)! : null;
      expect(ultima?.negrito).toBe(true);
      expect(ultima?.celulas[0]).toBe("Total geral");
      expect(String(ultima?.celulas.at(-1))).toContain("1.840,00");
    }
  });
});
