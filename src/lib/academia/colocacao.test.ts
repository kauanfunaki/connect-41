import { describe, expect, it } from "vitest";
import {
  faltaEmTexto, faltaParaOProximo, janelaDoGrafico, mesesDaJanela, pontosNormalizados, posicaoDoDia, serieDoGrafico, somarDias, ultimoDiaDoMes,
  variacaoEmTexto, type LinhaDoDia,
} from "./colocacao";
import type { Nivel } from "./regras";

// A coluna "Eu" do ranking (7A, MEL-970): quanto falta para o de cima e a
// série dos 30 dias. Pessoas fictícias.

const p = (posicao: number, userId: string, pontos: number) => ({ posicao, userId, pontos });

describe("faltaParaOProximo", () => {
  const ranking = [p(1, "ana", 70), p(2, "bia", 62.5), p(3, "caio", 60), p(4, "davi", 60)];

  it("a diferença para quem está logo acima, e os pontos sobre os dele", () => {
    expect(faltaParaOProximo(ranking, "caio")).toEqual({ posicao: 3, participantes: 4, acimaPosicao: 2, falta: 2.5, progresso: 0.96 });
  });

  it("o 1º não tem de quem correr atrás", () => {
    expect(faltaParaOProximo(ranking, "ana")).toEqual({ posicao: 1, participantes: 4, acimaPosicao: null, falta: null, progresso: 1 });
  });

  it("empate no número é zero: quem decide é o desempate", () => {
    expect(faltaParaOProximo(ranking, "davi")?.falta).toBe(0);
  });

  it("arredonda para cima em uma casa, sem tropeçar na vírgula flutuante", () => {
    expect(faltaParaOProximo([p(1, "ana", 52.25), p(2, "bia", 50)], "bia")?.falta).toBe(2.3);
    expect(faltaParaOProximo([p(1, "ana", 0.3), p(2, "bia", 0.1)], "bia")?.falta).toBe(0.2);
  });

  it("quem não está no ranking: nulo", () => {
    expect(faltaParaOProximo(ranking, "zeca")).toBeNull();
  });
});

describe("faltaEmTexto", () => {
  it("a unidade do teste e do recorte", () => {
    expect(faltaEmTexto("digitacao", null, { acimaPosicao: 11, falta: 3 })).toBe("Faltam 3 PPM para o 11º");
    expect(faltaEmTexto("digitacao", "medio", { acimaPosicao: 4, falta: 2.3 })).toBe("Faltam 2,3 PPM líquido para o 4º");
    expect(faltaEmTexto("atalhos", null, { acimaPosicao: 2, falta: 1 })).toBe("Falta 1 acerto para o 2º");
    expect(faltaEmTexto("logica", "facil", { acimaPosicao: 5, falta: 10 })).toBe("Faltam 10 pontos de precisão para o 5º");
    expect(faltaEmTexto("logica", null, { acimaPosicao: 5, falta: 120 })).toBe("Faltam 120 pontos para o 5º");
    expect(faltaEmTexto("media", null, { acimaPosicao: 8, falta: 1.5 })).toBe("Falta 1,5 ponto na média para o 8º");
  });

  it("o 1º e o empate", () => {
    expect(faltaEmTexto("digitacao", null, { acimaPosicao: null, falta: null })).toBe("Na frente de todos");
    expect(faltaEmTexto("numeros", null, { acimaPosicao: 3, falta: 0 })).toBe("Empatado com o 3º no número");
  });
});

describe("a janela dos 30 dias", () => {
  it("datas sem fuso: soma de dias e último dia do mês", () => {
    expect(somarDias("2026-12-02", -29)).toBe("2026-11-03");
    expect(somarDias("2024-02-28", 1)).toBe("2024-02-29");
    expect(ultimoDiaDoMes("2026-11")).toBe("2026-11-30");
    expect(ultimoDiaDoMes("2026-02")).toBe("2026-02-28");
  });

  it("no mês de hoje, termina hoje; num mês encerrado, no último dia dele", () => {
    expect(janelaDoGrafico("2026-12", "2026-12-02")).toEqual({ inicio: "2026-11-03", fim: "2026-12-02" });
    expect(janelaDoGrafico("2026-10", "2026-12-02")).toEqual({ inicio: "2026-10-02", fim: "2026-10-31" });
    expect(mesesDaJanela({ inicio: "2026-11-03", fim: "2026-12-02" })).toEqual(["2026-11", "2026-12"]);
    expect(mesesDaJanela({ inicio: "2026-10-02", fim: "2026-10-31" })).toEqual(["2026-10"]);
  });

  it("a posição do dia no eixo, de 0 a 1", () => {
    const j = { inicio: "2026-11-03", fim: "2026-12-02" };
    expect(posicaoDoDia("2026-11-03", j)).toBe(0);
    expect(posicaoDoDia("2026-12-02", j)).toBe(1);
    expect(posicaoDoDia("2026-11-18", j)).toBeCloseTo(15 / 29);
  });
});

const dig = (dia: string, nivel: Nivel, ppm: number, precisao = 100): LinhaDoDia => ({
  userId: "ana", dia, nivel, sectorCode: null, ppm, acertos: null, total: null, precisao, duracaoMs: 60_000,
});
const log = (dia: string, nivel: Nivel, acertos: number): LinhaDoDia => ({
  userId: "ana", dia, nivel, sectorCode: null, ppm: null, acertos, total: 10, precisao: acertos * 10, duracaoMs: 120_000,
});

describe("serieDoGrafico", () => {
  const janela = { inicio: "2026-11-03", fim: "2026-12-02" };

  it("um ponto por dia, do mais antigo ao mais novo, e a variação entre o primeiro e o último", () => {
    const s = serieDoGrafico("digitacao", "medio", [dig("2026-11-20", "medio", 50), dig("2026-11-10", "medio", 40), dig("2026-11-20", "medio", 55)], janela);
    expect(s.pontos).toEqual([{ dia: "2026-11-10", valor: 40 }, { dia: "2026-11-20", valor: 55 }]);
    expect(s.variacao).toBe(15);
  });

  it("todos os níveis: o PPM médio ponderado do dia, como no ranking", () => {
    // fácil 60 (peso 1,0) e difícil 40 (peso 1,8): (60 + 72) / 2,8 = 47,1 → 47.
    const s = serieDoGrafico("digitacao", null, [dig("2026-11-10", "facil", 60), dig("2026-11-10", "dificil", 40)], janela);
    expect(s.pontos).toEqual([{ dia: "2026-11-10", valor: 47 }]);
    expect(s.variacao).toBeNull();
  });

  it("fora da janela e de outro nível não entram", () => {
    const s = serieDoGrafico("digitacao", "medio", [dig("2026-11-02", "medio", 90), dig("2026-12-03", "medio", 90), dig("2026-11-15", "facil", 90)], janela);
    expect(s.pontos).toEqual([]);
  });

  it("lógica: a precisão do dia", () => {
    const s = serieDoGrafico("logica", null, [log("2026-11-05", "facil", 7), log("2026-11-06", "facil", 9)], janela);
    expect(s.pontos.map((x) => x.valor)).toEqual([70, 90]);
    expect(variacaoEmTexto("logica", s.variacao!)).toBe("+20%");
  });

  it("os pontos normalizados para o Sparkline; série reta fica no meio", () => {
    const pontos = [{ dia: "2026-11-03", valor: 40 }, { dia: "2026-12-02", valor: 60 }];
    expect(pontosNormalizados(pontos, janela)).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    expect(pontosNormalizados([{ dia: "2026-11-03", valor: 5 }, { dia: "2026-12-02", valor: 5 }], janela).map((x) => x.y)).toEqual([0.5, 0.5]);
  });

  it("a variação em texto", () => {
    expect(variacaoEmTexto("digitacao", 8)).toBe("+8 PPM");
    expect(variacaoEmTexto("atalhos", -2)).toBe("−2 acertos");
    expect(variacaoEmTexto("numeros", 0)).toBe("Sem variação");
  });
});
