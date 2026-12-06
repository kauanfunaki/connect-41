import { describe, expect, it } from "vitest";
import { comDetalhe, detalheValido, montarPrevisto, type TituloDoPrevisto } from "./projecao";

// O previsto por categoria ou por cliente ou fornecedor (06/12/2026, MEL-1150).
const titulo = (id: string, contraparte: string, categoryId: string, centavos: number): TituloDoPrevisto =>
  ({ id, contraparte, categoryId, descricao: null, kind: "PAGAR", centavos, vencimentoKey: "2026-12-10", previsaoKey: null }) as unknown as TituloDoPrevisto;

const classificar = (t: TituloDoPrevisto) => ({ linha: "impostos", item: t.categoryId === "c1" ? "Aluguel" : "Energia" });

describe("comDetalhe", () => {
  it("por categoria, o classificador de sempre", () => {
    expect(comDetalhe(classificar, "categoria")).toBe(classificar);
  });

  it("por cliente ou fornecedor, a mesma linha e o nome da contraparte dentro", () => {
    const c = comDetalhe(classificar, "contraparte");
    expect(c(titulo("1", "Fornecedor Exemplo", "c1", 100))).toEqual({ linha: "impostos", item: "Fornecedor Exemplo" });
    expect(c(titulo("2", "  ", "c2", 100))).toEqual({ linha: "impostos", item: "Sem cliente ou fornecedor" });
  });

  it("só \"contraparte\" troca o detalhe; o resto é categoria", () => {
    expect(detalheValido("contraparte")).toBe("contraparte");
    expect(detalheValido("categoria")).toBe("categoria");
    expect(detalheValido("qualquer")).toBe("categoria");
    expect(detalheValido(undefined)).toBe("categoria");
  });
});

describe("o previsto por cliente ou fornecedor", () => {
  it("soma as contas do mesmo fornecedor num item, em categorias diferentes", () => {
    const titulos = [titulo("1", "Fornecedor Exemplo", "c1", 1000), titulo("2", "Fornecedor Exemplo", "c2", 500), titulo("3", "Outro Exemplo", "c1", 200)];
    const comum = { titulos, regras: { diasReceber: 0, diasPagar: 0, semBanco: new Set<string>() }, hojeKey: "2026-12-01", granularidade: "meses" as const, saldoInicial: 0 };
    const porContraparte = montarPrevisto({ ...comum, classificar: comDetalhe(classificar, "contraparte") });
    const porCategoria = montarPrevisto({ ...comum, classificar });
    const itens = (p: typeof porCategoria) => p.grupos.flatMap((g) => g.linhas.flatMap((l) => l.itens.map((i) => i.nome))).sort();
    expect(itens(porContraparte)).toEqual(["Fornecedor Exemplo", "Outro Exemplo"]);
    expect(itens(porCategoria)).toEqual(["Aluguel", "Energia"]);
    // O total não muda com o detalhe.
    expect(porContraparte.variacao).toEqual(porCategoria.variacao);
  });
});
