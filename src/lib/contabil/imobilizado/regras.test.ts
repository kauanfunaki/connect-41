import { describe, expect, it } from "vitest";
import {
  acumuladaAte,
  bemNaCompetencia,
  competenciaAnterior,
  depreciacaoDoMes,
  lancamentosDoMes,
  mesesDepreciados,
  relatorioPorConta,
  taxaDeTexto,
  taxaSugerida,
  ultimoDiaDoMes,
  type BemParaDepreciar,
} from "./regras";

const bem = (b: Partial<BemParaDepreciar> = {}): BemParaDepreciar => ({
  id: "b1",
  descricao: "Notebook",
  categoria: "computadores",
  contaBem: "120",
  contaDepreciacao: "130",
  contaDespesa: "450",
  dataAquisicao: "2026-01-15",
  valorCentavos: 1200000,
  taxaAnual: 20,
  dataBaixa: null,
  ...b,
});

describe("taxas sugeridas", () => {
  it("as da IN RFB 1.700/2017 para as categorias comuns", () => {
    expect(taxaSugerida("edificacoes")).toBe(4);
    expect(taxaSugerida("maquinas")).toBe(10);
    expect(taxaSugerida("moveis")).toBe(10);
    expect(taxaSugerida("veiculos")).toBe(20);
    expect(taxaSugerida("computadores")).toBe(20);
    expect(taxaSugerida("outro")).toBeNull();
  });
  it("lê a taxa digitada", () => {
    expect(taxaDeTexto("10,5")).toBe(10.5);
    expect(taxaDeTexto("200")).toBeNull();
    expect(taxaDeTexto("abc")).toBeNull();
  });
});

describe("depreciação linear", () => {
  it("começa no mês seguinte ao da aquisição", () => {
    expect(mesesDepreciados(bem(), "2026-01")).toBe(0);
    expect(depreciacaoDoMes(bem(), "2026-01")).toBe(0);
    // 12.000,00 × 20% / 12 = 200,00
    expect(depreciacaoDoMes(bem(), "2026-02")).toBe(20000);
    expect(acumuladaAte(bem(), "2026-12")).toBe(220000);
  });

  it("nunca passa do valor do bem", () => {
    const b = bem({ dataAquisicao: "2020-01-10" });
    expect(acumuladaAte(b, "2026-12")).toBe(1200000);
    expect(depreciacaoDoMes(b, "2026-12")).toBe(0);
    // 5 anos a 20%: o 60º mês é 2025-01 e fecha o valor.
    expect(depreciacaoDoMes(b, "2025-01")).toBe(20000);
    expect(depreciacaoDoMes(b, "2025-02")).toBe(0);
  });

  it("a baixa para a depreciação a partir do mês seguinte", () => {
    const b = bem({ dataBaixa: "2026-06-10" });
    expect(depreciacaoDoMes(b, "2026-06")).toBe(20000);
    expect(depreciacaoDoMes(b, "2026-07")).toBe(0);
    expect(bemNaCompetencia(b, "2026-06")).toBe(true);
    expect(bemNaCompetencia(b, "2026-07")).toBe(false);
  });

  it("a soma dos meses bate com o acumulado, sem sobra de arredondamento", () => {
    const b = bem({ valorCentavos: 100001, taxaAnual: 10 });
    let soma = 0;
    let c = "2026-01";
    for (let i = 0; i < 150; i++) {
      c = i === 0 ? "2026-02" : (() => { const [a, m] = c.split("-").map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`; })();
      soma += depreciacaoDoMes(b, c);
    }
    expect(soma).toBe(acumuladaAte(b, c));
    expect(soma).toBe(100001);
  });

  it("vira o ano na competência anterior e acha o último dia", () => {
    expect(competenciaAnterior("2026-01")).toBe("2025-12");
    expect(ultimoDiaDoMes("2028-02")).toBe("2028-02-29");
  });
});

describe("lançamento do mês e relatório", () => {
  it("D despesa / C depreciação acumulada, no último dia, só de quem depreciou", () => {
    const linhas = lancamentosDoMes([bem(), bem({ id: "b2", dataAquisicao: "2026-03-01" })], "2026-03", "7");
    expect(linhas).toEqual([
      { dataKey: "2026-03-31", debito: "450", credito: "130", centavos: 20000, codigoHistorico: "", complemento: "Depreciação 03/2026 - Notebook", codigoFilial: "7" },
    ]);
  });

  it("agrupa por conta do bem, com o residual", () => {
    const r = relatorioPorConta([bem(), bem({ id: "b2", contaBem: "110", valorCentavos: 600000, taxaAnual: 10 })], "2026-02");
    expect(r.linhas.map((l) => l.contaBem)).toEqual(["110", "120"]);
    expect(r.total.valorCentavos).toBe(1800000);
    expect(r.total.doMesCentavos).toBe(20000 + 5000);
    expect(r.total.residualCentavos).toBe(1800000 - 25000);
  });
});
