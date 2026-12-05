import { describe, expect, it } from "vitest";
import { diasDoGrafico, seriesComparadas, variacao, variacaoEmTexto, vereditoDaCobertura } from "./cobertura";

// A tela Cobertura do Fiscal (04/12/2026, MIG-1056 fase 3, desenho A).
describe("Cobertura do mês", () => {
  it("o veredito com os nomes do SPED Generator, e o tom que não depende só da cor", () => {
    expect(vereditoDaCobertura("verde")).toEqual({ rotulo: "Pode gerar", tom: "sucesso" });
    expect(vereditoDaCobertura("amarelo")).toEqual({ rotulo: "Gere sabendo disto", tom: "atencao" });
    expect(vereditoDaCobertura("vermelho")).toEqual({ rotulo: "Não gere assim", tom: "perigo" });
    expect(vereditoDaCobertura("neutro").rotulo).toBe("Sem avaliação");
    expect(vereditoDaCobertura(undefined).rotulo).toBe("Sem avaliação");
  });
  it("a variação do motor é fração: −0,41 é −41%; sem o mês anterior, não há variação", () => {
    expect(variacaoEmTexto(-0.41)).toBe("−41%");
    expect(variacaoEmTexto(0.025)).toBe("+2,5%");
    expect(variacaoEmTexto(0)).toBe("0%");
    expect(variacaoEmTexto(null)).toBe("—");
    expect(variacao(110, 100)).toBeCloseTo(0.1);
    expect(variacao(110, null)).toBeNull();
    expect(variacao(110, 0)).toBeNull();
  });
  it("um dia por coluna, do 1º ao último dia, com zero no dia sem CT-e e a marca dos dias sem nada", () => {
    const dias = diasDoGrafico("2026-02", { cte_por_dia: { "2026-02-01": 510, "2026-02-03": 12 }, dias_sem_nada: ["2026-02-02"] });
    expect(dias).toHaveLength(28);
    expect(dias.slice(0, 3)).toEqual([
      { dia: "01", data: "2026-02-01", cte: 510, semNada: false },
      { dia: "02", data: "2026-02-02", cte: 0, semNada: true },
      { dia: "03", data: "2026-02-03", cte: 12, semNada: false },
    ]);
  });
  it("as séries das duas competências lado a lado, na ordem numérica", () => {
    expect(seriesComparadas({ "2": 578, "1": 11902, "10": 5 }, { "1": 11610, "2": 502 })).toEqual([
      { serie: "1", atual: 11902, anterior: 11610, variacao: (11902 - 11610) / 11610 },
      { serie: "2", atual: 578, anterior: 502, variacao: (578 - 502) / 502 },
      { serie: "10", atual: 5, anterior: null, variacao: null },
    ]);
    expect(seriesComparadas({ "1": 3 }, null)[0]).toEqual({ serie: "1", atual: 3, anterior: null, variacao: null });
  });
});
