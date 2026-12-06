import { describe, expect, it } from "vitest";
import { diasDoGrafico, mesesDoAno, seriesComparadas, tiposDaCobertura, variacao, variacaoEmTexto, vereditoDaCobertura } from "./cobertura";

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

// A Cobertura no alto do Progresso (06/12/2026, MEL-1132, seção 5 A).
describe("a cobertura no Progresso", () => {
  const reg = (competencia: string, cte_total: number | null, nfe_total: number | null) => ({ competencia, cte_total, nfe_total });
  it("cada tipo contra o mês anterior, com a variação de CT-e do motor quando ela vem", () => {
    const [cte, nfe] = tiposDaCobertura(reg("2026-11", 590, 110), reg("2026-10", 1000, 100), "-0.4100");
    expect(cte).toEqual({ chave: "cte", rotulo: "CT-e de saída", quantidade: 590, detalhe: "−41% contra out/2026" });
    expect(nfe).toEqual({ chave: "nfe", rotulo: "NF-e de entrada", quantidade: 110, detalhe: "+10% contra out/2026" });
    expect(tiposDaCobertura(reg("2026-11", 5, 5), null, null)[0].detalhe).toBe("Sem mês anterior apurado");
  });
  it("sem cobertura, ou com zero de um tipo, o tipo fica sem número e com o caminho, nunca um zero conferido", () => {
    expect(tiposDaCobertura(null, null, null).map((t) => [t.quantidade, t.detalhe])).toEqual([
      [null, "Cobertura não apurada: envie os documentos ou apure"],
      [null, "Cobertura não apurada: envie os documentos ou apure"],
    ]);
    const [cte, nfe] = tiposDaCobertura(reg("2026-11", 0, 12), null, null);
    expect(cte).toMatchObject({ quantidade: null, detalhe: "Envie os documentos do mês" });
    expect(nfe.quantidade).toBe(12);
  });
  it("os 12 meses do ano, com a situação de cada apuração e “Não apurada” no resto", () => {
    const item = (competencia: string, estado: "ok" | "apurando" | "erro", semaforo: "verde" | "amarelo" | "vermelho" | "neutro" | null, abandonada = false) => ({ competencia, estado, abandonada, avaliacao: semaforo ? { semaforo } : null });
    const meses = mesesDoAno("2026-11", [item("2026-11", "ok", "verde"), item("2026-11", "ok", "vermelho"), item("2026-10", "ok", "amarelo"), item("2026-09", "apurando", null, true), item("2026-08", "erro", null), item("2025-11", "ok", "verde")]);
    expect(meses).toHaveLength(12);
    expect(meses[0]).toEqual({ competencia: "2026-01", rotulo: "jan", apurada: false, situacao: { tom: "neutro", texto: "Não apurada" } });
    expect(meses.slice(7, 11).map((m) => m.situacao.texto)).toEqual(["Erro", "Abandonada", "Conferir", "Coberta"]);
    expect(mesesDoAno("2026", [])).toEqual([]);
  });
});
