import { describe, expect, it } from "vitest";
import { conferirContasDoCmv, previaDoCmv, type EntradaDoCmv } from "./cmv";
import { totaisDoLote } from "./partidas";

const estoque = { id: "est", classificacao: "1.1.03.0001", descricao: "Estoque de mercadorias" };
const custo = { id: "cmv", classificacao: "4.1.01.0001", descricao: "CMV" };
const base = (mudar: Partial<EntradaDoCmv> = {}): EntradaDoCmv => ({ dataKey: "2026-12-31", estoque, estoqueInicial: 10000, estoqueNaData: 10000, compras: [], custo, estoqueFinal: 0, ...mudar });

describe("CMV/CPV pelo inventário", () => {
  it("compras em conta própria: EI 100 + compras 500 − EF 150 = 450", () => {
    const p = previaDoCmv(base({ compras: [{ id: "comp", classificacao: "4.1.02.0001", descricao: "Compras", saldo: 50000 }], estoqueFinal: 15000 }));
    expect(p).toMatchObject({ estoqueInicial: 10000, compras: 50000, estoqueFinal: 15000, custo: 45000 });
    expect(p.partidas.map((x) => [x.contaId, x.natureza, x.centavos])).toEqual([["cmv", "D", 45000], ["est", "D", 5000], ["comp", "C", 50000]]);
    expect(totaisDoLote(p.partidas).diferenca).toBe(0);
    expect(p.partidas[0].historico).toBe("CMV/CPV apurado pelo inventário em 31/12/2026");
  });

  it("compras direto no estoque: o estoque vai ao inventário e a diferença é o custo", () => {
    const p = previaDoCmv(base({ estoqueNaData: 60000, estoqueFinal: 15000 }));
    expect(p).toMatchObject({ compras: 50000, custo: 45000 });
    expect(p.partidas.map((x) => [x.contaId, x.natureza, x.centavos])).toEqual([["cmv", "D", 45000], ["est", "C", 45000]]);
  });

  it("depois da apuração não há o que apurar de novo", () => {
    expect(previaDoCmv(base({ estoqueNaData: 15000, estoqueFinal: 15000 })).partidas).toEqual([]);
  });

  it("confere as contas escolhidas", () => {
    const ok = { analitica: true, ativa: true };
    const ids = { estoque: "est", custo: "cmv" };
    expect(conferirContasDoCmv({ ...ok, classificacao: "1.1.03" }, { ...ok, classificacao: "4.1.01" }, [], ids)).toBeNull();
    expect(conferirContasDoCmv({ ...ok, classificacao: "4.1.03" }, { ...ok, classificacao: "4.1.01" }, [], ids)).toContain("Ativo");
    expect(conferirContasDoCmv({ ...ok, classificacao: "1.1.03" }, { ...ok, classificacao: "2.1.01" }, [], ids)).toContain("resultado");
    expect(conferirContasDoCmv({ ...ok, classificacao: "1.1.03" }, { ...ok, classificacao: "4.1.01" }, [{ id: "est", analitica: true }], ids)).toContain("compras");
  });
});
