import { describe, expect, it } from "vitest";
import {
  diasDeTrabalhoDoMes, evolucaoDaPessoa, maiorDiaCheio, maiorSerieComPrecisaoTotal, maiorSerieDeMetas, maiorSerieNoPodio, maisParabensNumMes,
  maisPrimeirosNoMesmoMes, mesesDaVirada, mesesSemFalta,
} from "./fatos";
import type { Nivel } from "./regras";

describe("Mão cirúrgica: maiorSerieComPrecisaoTotal", () => {
  it("conta só as seguidas com 100%", () => {
    expect(maiorSerieComPrecisaoTotal([100, 100, 98, 100, 100, 100, 99])).toBe(3);
    expect(maiorSerieComPrecisaoTotal([100, 99.5, 100])).toBe(1);
    expect(maiorSerieComPrecisaoTotal([])).toBe(0);
  });
});

describe("Hall: Trinca de ouro e Dono do pódio", () => {
  const hall = [
    { mes: "2026-08", categoria: "digitacao", posicao: 1 },
    { mes: "2026-08", categoria: "logica", posicao: 1 },
    { mes: "2026-08", categoria: "evolucao", posicao: 1 },
    { mes: "2026-08", categoria: "atalhos", posicao: 2 },
    { mes: "2026-09", categoria: "digitacao", posicao: 3 },
    { mes: "2026-10", categoria: "digitacao", posicao: 2 },
    { mes: "2026-12", categoria: "digitacao", posicao: 1 },
  ];

  it("1º em testes diferentes no mesmo mês: a maior evolução não conta, nem o 2º lugar", () => {
    expect(maisPrimeirosNoMesmoMes(hall)).toBe(2);
    expect(maisPrimeirosNoMesmoMes([...hall, { mes: "2026-08", categoria: "numeros", posicao: 1 }])).toBe(3);
    expect(maisPrimeirosNoMesmoMes([])).toBe(0);
  });

  it("meses seguidos no pódio do mesmo teste; um mês fora quebra", () => {
    expect(maiorSerieNoPodio(hall)).toBe(3);
    expect(maiorSerieNoPodio(hall.filter((l) => l.mes !== "2026-09"))).toBe(1);
  });

  it("a série passa da virada do ano", () => {
    const virada = ["2026-11", "2026-12", "2027-01"].map((mes) => ({ mes, categoria: "logica", posicao: 3 }));
    expect(maiorSerieNoPodio(virada)).toBe(3);
  });

  it("pódio em testes diferentes não soma", () => {
    expect(maiorSerieNoPodio([
      { mes: "2026-01", categoria: "digitacao", posicao: 1 },
      { mes: "2026-02", categoria: "logica", posicao: 1 },
      { mes: "2026-03", categoria: "numeros", posicao: 1 },
    ])).toBe(1);
  });
});

describe("Dia cheio", () => {
  it("o dia com mais tentativas valendo", () => {
    expect(maiorDiaCheio([["2026-12-01", 5], ["2026-12-02", 12]])).toBe(12);
    expect(maiorDiaCheio([])).toBe(0);
  });
});

describe("Mês sem falta: os dias de trabalho do escritório", () => {
  const feriados = new Set(["2026-11-02", "2026-11-20"]);

  it("segunda a sexta, fora os feriados do escritório", () => {
    const dias = diasDeTrabalhoDoMes("2026-11", feriados);
    expect(dias[0]).toBe("2026-11-03");
    expect(dias).not.toContain("2026-11-20");
    expect(dias).not.toContain("2026-11-07");
    expect(dias).toHaveLength(19);
  });

  it("todos os dias de trabalho feitos: um mês; o feriado não precisa", () => {
    const dias = diasDeTrabalhoDoMes("2026-11", feriados);
    expect(mesesSemFalta(dias, "2026-12-02", feriados)).toBe(1);
    expect(mesesSemFalta([...dias, "2026-11-07"], "2026-12-02", feriados)).toBe(1);
  });

  it("um dia de trabalho perdido: nenhum", () => {
    const dias = diasDeTrabalhoDoMes("2026-11", feriados).filter((d) => d !== "2026-11-17");
    expect(mesesSemFalta(dias, "2026-12-02", feriados)).toBe(0);
  });

  it("o mês em andamento só conta no último dia de trabalho", () => {
    const dias = diasDeTrabalhoDoMes("2026-11", feriados);
    expect(mesesSemFalta(dias.slice(0, -1), "2026-11-27", feriados)).toBe(0);
    expect(mesesSemFalta(dias, "2026-11-30", feriados)).toBe(1);
  });

  it("sem os feriados do escritório, o feriado vira dia de trabalho e falta", () => {
    expect(mesesSemFalta(diasDeTrabalhoDoMes("2026-11", feriados), "2026-12-02")).toBe(0);
  });
});

describe("Virada: a evolução da pessoa sobre a própria média", () => {
  const linha = (mes: string, ppm: number, nivel: Nivel = "facil") => ({
    userId: "u1", mes, nivel, sectorCode: null, ppm, acertos: null, total: null, precisao: 100, duracaoMs: 60_000,
  });

  it("o número do mês do resultado contra a média dos números dos 3 meses anteriores", () => {
    // Dezembro: 100 (o melhor do mês). Média de setembro a novembro: (70 + 80 + 90) / 3 = 80 → +25%.
    const linhas = [linha("2026-12", 100), linha("2026-12", 90), linha("2026-11", 90), linha("2026-10", 80), linha("2026-09", 70)];
    expect(evolucaoDaPessoa("digitacao", linhas, "2026-12")).toBe(25);
  });

  it("uma tentativa no mês já basta (a regra não pede mínimo)", () => {
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 100), linha("2026-11", 80)], "2026-12")).toBe(25);
  });

  it("mês anterior sem resultado fica de fora da média", () => {
    // Só outubro tem resultado: a média é 80, e não (0 + 80 + 0) / 3.
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 100), linha("2026-10", 80)], "2026-12")).toBe(25);
  });

  it("só os 3 meses anteriores: o 4º mês para trás não entra", () => {
    // Agosto fica de fora: com só ele antes, não há média — não ganha; e não puxa a média de setembro.
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 100), linha("2026-08", 50)], "2026-12")).toBeNull();
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 100), linha("2026-09", 80), linha("2026-08", 200)], "2026-12")).toBe(25);
  });

  it("sem nenhum mês anterior com resultado, ou sem resultado no mês: não ganha", () => {
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 100), linha("2026-12", 100)], "2026-12")).toBeNull();
    expect(evolucaoDaPessoa("digitacao", [linha("2026-11", 100)], "2026-12")).toBeNull();
    expect(evolucaoDaPessoa("digitacao", [], "2026-12")).toBeNull();
  });

  it("piorar dá negativo (não ganha)", () => {
    expect(evolucaoDaPessoa("digitacao", [linha("2026-12", 60), linha("2026-11", 80)], "2026-12")).toBe(-25);
  });

  it("atravessa a virada do ano", () => {
    expect(evolucaoDaPessoa("digitacao", [linha("2027-01", 100), linha("2026-12", 80)], "2027-01")).toBe(25);
  });

  it("lê o mês do resultado e os 3 anteriores, de uma vez", () => {
    expect(mesesDaVirada("2026-02")).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
  });
});

describe("Querido da equipe", () => {
  it("soma o ranking/Hall e o Feed no mesmo mês", () => {
    expect(maisParabensNumMes([["2026-11", 12], ["2026-12", 3]], [["2026-11", 8]])).toBe(20);
    expect(maisParabensNumMes([], [])).toBe(0);
  });
});

describe("Três metas: batidas no prazo, uma atrás da outra", () => {
  const batida = (prazo: string, dia: string) => ({ prazo, diaBatida: dia, encerrada: true });

  it("três seguidas no prazo", () => {
    expect(maiorSerieDeMetas([batida("2026-10-10", "2026-10-05"), batida("2026-10-31", "2026-10-31"), batida("2026-11-30", "2026-11-20")], "2026-12-02")).toBe(3);
  });

  it("batida depois do prazo zera", () => {
    expect(maiorSerieDeMetas([batida("2026-10-10", "2026-10-05"), batida("2026-10-31", "2026-11-02"), batida("2026-11-30", "2026-11-20")], "2026-12-02")).toBe(1);
  });

  it("trocada sem bater, ou vencida, zera; a de agora em andamento não zera nem soma", () => {
    const trocada = { prazo: "2026-12-31", diaBatida: null, encerrada: true };
    const vencida = { prazo: "2026-11-01", diaBatida: null, encerrada: false };
    const andamento = { prazo: "2026-12-31", diaBatida: null, encerrada: false };
    expect(maiorSerieDeMetas([batida("2026-10-10", "2026-10-05"), trocada, batida("2026-11-30", "2026-11-20")], "2026-12-02")).toBe(1);
    expect(maiorSerieDeMetas([batida("2026-09-10", "2026-09-05"), vencida], "2026-12-02")).toBe(1);
    expect(maiorSerieDeMetas([batida("2026-09-10", "2026-09-05"), batida("2026-10-10", "2026-10-05"), andamento], "2026-12-02")).toBe(2);
  });
});
