import { describe, expect, it } from "vitest";
import { ehDiaDeTrabalho, indiceDoDesafio, quadroDaSequencia, segundaDaSemana, sequenciaDeDias } from "./sequencia";

// Novembro de 2026: 02 e 09 são segundas; 07 e 08, sábado e domingo; 11 é quarta.

describe("sequenciaDeDias", () => {
  it("sem dia feito, zero", () => {
    expect(sequenciaDeDias([], "2026-11-11")).toEqual({ atual: 0, maior: 0, feitoHoje: false, folgaUsada: false });
  });

  it("dias seguidos contam, e hoje feito entra", () => {
    const s = sequenciaDeDias(["2026-11-09", "2026-11-10", "2026-11-11"], "2026-11-11");
    expect(s).toMatchObject({ atual: 3, maior: 3, feitoHoje: true });
  });

  it("hoje ainda sem o desafio não quebra", () => {
    expect(sequenciaDeDias(["2026-11-09", "2026-11-10"], "2026-11-11").atual).toBe(2);
  });

  it("o fim de semana não quebra", () => {
    // Quinta e sexta, pula sábado e domingo, segunda.
    expect(sequenciaDeDias(["2026-11-05", "2026-11-06", "2026-11-09"], "2026-11-09").atual).toBe(3);
  });

  it("o fim de semana feito soma (resposta do Kauan ao 7B)", () => {
    expect(sequenciaDeDias(["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"], "2026-11-09").atual).toBe(4);
    expect(sequenciaDeDias(["2026-11-07", "2026-11-08"], "2026-11-08")).toMatchObject({ atual: 2, maior: 2, feitoHoje: true });
    // Feito só no sábado, sem o domingo: o domingo não quebra.
    expect(sequenciaDeDias(["2026-11-06", "2026-11-07", "2026-11-09"], "2026-11-09").atual).toBe(3);
  });

  it("um dia útil perdido na semana é perdoado", () => {
    // Segunda feita, terça perdida, quarta feita.
    const s = sequenciaDeDias(["2026-11-09", "2026-11-11"], "2026-11-11");
    expect(s).toMatchObject({ atual: 2, folgaUsada: true });
  });

  it("o segundo dia útil perdido na mesma semana zera", () => {
    // Segunda feita, terça e quarta perdidas, quinta feita.
    expect(sequenciaDeDias(["2026-11-09", "2026-11-12"], "2026-11-12")).toMatchObject({ atual: 1, maior: 1 });
  });

  it("a folga é uma por semana: semanas diferentes perdoam um dia cada", () => {
    // Sexta 06 perdida (semana de 02), terça 10 perdida (semana de 09).
    const feitos = ["2026-11-04", "2026-11-05", "2026-11-09", "2026-11-11"];
    expect(sequenciaDeDias(feitos, "2026-11-11").atual).toBe(4);
  });

  it("a maior sequência fica mesmo depois de zerar", () => {
    const feitos = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-12"];
    const s = sequenciaDeDias(feitos, "2026-11-12");
    expect(s.maior).toBe(5);
    expect(s.atual).toBe(1);
  });

  it("dia repetido conta uma vez e dia futuro é ignorado", () => {
    expect(sequenciaDeDias(["2026-11-10", "2026-11-10", "2026-11-11", "2026-11-12"], "2026-11-11")).toMatchObject({ atual: 2, feitoHoje: true });
  });
});

describe("sequenciaDeDias com os feriados do escritório (7B, decisão 15)", () => {
  // Sexta 20/11/2026 é feriado (Consciência Negra); a semana de 16 a 20.
  const feriados = new Set(["2026-11-20"]);

  it("o feriado do escritório não quebra a sequência nem gasta a folga", () => {
    const feitos = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-23"];
    const s = sequenciaDeDias(feitos, "2026-11-23", feriados);
    expect(s).toMatchObject({ atual: 5, maior: 5, folgaUsada: false });
    // Sem o feriado no calendário, a sexta perdida gastava a folga daquela semana.
    expect(sequenciaDeDias(feitos, "2026-11-23").atual).toBe(5);
  });

  it("com o feriado, a folga da semana continua valendo para outro dia", () => {
    // Terça 17 perdida (folga) e sexta 20 feriado: a sequência segue.
    const feitos = ["2026-11-16", "2026-11-18", "2026-11-19", "2026-11-23"];
    expect(sequenciaDeDias(feitos, "2026-11-23", feriados).atual).toBe(4);
    // Sem o feriado, a sexta seria o segundo dia perdido na semana e zeraria.
    expect(sequenciaDeDias(feitos, "2026-11-23").atual).toBe(1);
  });

  it("o segundo dia de trabalho perdido na semana ainda zera, com feriado no meio", () => {
    // Terça 17 e quinta 19 perdidas: a folga cobre uma só.
    const feitos = ["2026-11-16", "2026-11-18", "2026-11-23"];
    expect(sequenciaDeDias(feitos, "2026-11-23", feriados)).toMatchObject({ atual: 1, maior: 2 });
  });

  it("o desafio feito no feriado soma (resposta do Kauan ao 7B)", () => {
    const feitos = ["2026-11-19", "2026-11-20", "2026-11-23"];
    expect(sequenciaDeDias(feitos, "2026-11-23", feriados).atual).toBe(3);
  });

  it("aceita o Map data → nome de feriadosDoEscritorio", () => {
    const mapa = new Map([["2026-11-20", "Consciência Negra"]]);
    expect(sequenciaDeDias(["2026-11-19", "2026-11-23"], "2026-11-23", mapa).folgaUsada).toBe(false);
  });

  it("ehDiaDeTrabalho: segunda a sexta, fora os feriados", () => {
    expect(ehDiaDeTrabalho("2026-11-19", feriados)).toBe(true);
    expect(ehDiaDeTrabalho("2026-11-20", feriados)).toBe(false);
    expect(ehDiaDeTrabalho("2026-11-21", feriados)).toBe(false);
    expect(ehDiaDeTrabalho("2026-11-20")).toBe(true);
  });
});

describe("sequenciaDeDias com as ausências da pessoa (Notion 07/12, ponto 15)", () => {
  // Férias de terça 17 a quinta 19/11/2026.
  const ausencias = new Set(["2026-11-17", "2026-11-18", "2026-11-19"]);

  it("a ausência não quebra a sequência nem gasta a folga da semana", () => {
    const feitos = ["2026-11-13", "2026-11-16", "2026-11-23"];
    // Sexta 20 perdida: a folga da semana cobre, porque os dias de férias não a gastaram.
    expect(sequenciaDeDias(feitos, "2026-11-23", new Set(), ausencias)).toMatchObject({ atual: 3, folgaUsada: false });
    // Sem as ausências, a terça e a quarta perdidas zeravam.
    expect(sequenciaDeDias(feitos, "2026-11-23").atual).toBe(1);
  });

  it("o dia ausente não soma sozinho; feito, soma", () => {
    expect(sequenciaDeDias(["2026-11-16", "2026-11-20"], "2026-11-20", new Set(), ausencias).atual).toBe(2);
    expect(sequenciaDeDias(["2026-11-16", "2026-11-18", "2026-11-20"], "2026-11-20", new Set(), ausencias).atual).toBe(3);
  });

  it("o dia sem expediente do escritório entra pelos feriados (férias coletivas)", () => {
    const coletivas = new Map([["2026-11-17", "Férias coletivas"], ["2026-11-18", "Férias coletivas"], ["2026-11-19", "Férias coletivas"]]);
    expect(sequenciaDeDias(["2026-11-16", "2026-11-20"], "2026-11-20", coletivas).atual).toBe(2);
  });

  it("no quadro, a ausência sem o desafio aparece como ausência", () => {
    const q = quadroDaSequencia(["2026-11-16"], "2026-11-25", new Map(), undefined, ausencias);
    const estado = Object.fromEntries(q.flatMap((s) => s.dias.map((d) => [d.dia, d.estado])));
    expect(estado["2026-11-17"]).toBe("ausencia");
    expect(estado["2026-11-20"]).toBe("perdido");
  });
});

describe("quadroDaSequencia", () => {
  const feriados = new Map([["2026-11-20", "Consciência Negra"]]);

  it("três semanas de segunda a sexta, terminando na de hoje", () => {
    const q = quadroDaSequencia(["2026-11-10", "2026-11-11"], "2026-11-25", feriados);
    expect(q.map((s) => s.segunda)).toEqual(["2026-11-09", "2026-11-16", "2026-11-23"]);
    expect(q.every((s) => s.dias.length === 5)).toBe(true);
  });

  it("o estado de cada dia", () => {
    const q = quadroDaSequencia(["2026-11-17", "2026-11-20", "2026-11-23"], "2026-11-25", feriados);
    const estado = Object.fromEntries(q.flatMap((s) => s.dias.map((d) => [d.dia, d.estado])));
    expect(estado["2026-11-16"]).toBe("vazio"); // antes do primeiro desafio
    expect(estado["2026-11-17"]).toBe("feito");
    expect(estado["2026-11-18"]).toBe("perdido");
    expect(estado["2026-11-20"]).toBe("feito"); // feito no feriado: soma
    expect(estado["2026-11-25"]).toBe("hoje");
    expect(estado["2026-11-26"]).toBe("vazio");
    expect(q[1].dias[4].feriado).toBe("Consciência Negra");
  });

  it("feriado sem o desafio aparece como feriado", () => {
    const q = quadroDaSequencia(["2026-11-17"], "2026-11-25", feriados);
    expect(q[1].dias[4]).toMatchObject({ dia: "2026-11-20", estado: "feriado", feriado: "Consciência Negra" });
  });

  it("hoje feito aparece como feito", () => {
    const q = quadroDaSequencia(["2026-11-25"], "2026-11-25");
    expect(q[2].dias[2]).toMatchObject({ dia: "2026-11-25", estado: "feito", feriado: null });
  });
});

describe("segundaDaSemana e indiceDoDesafio", () => {
  it("a semana começa na segunda", () => {
    expect(segundaDaSemana("2026-11-11")).toBe("2026-11-09");
    expect(segundaDaSemana("2026-11-08")).toBe("2026-11-02");
    expect(segundaDaSemana("2026-11-09")).toBe("2026-11-09");
  });

  it("o mesmo dia dá o mesmo texto, dentro do banco", () => {
    for (const dia of ["2026-11-11", "2026-12-31", "2027-01-01"]) {
      const i = indiceDoDesafio(dia, 7);
      expect(i).toBe(indiceDoDesafio(dia, 7));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(7);
    }
    expect(indiceDoDesafio("2026-11-11", 0)).toBe(0);
  });

  it("dias seguidos não ficam todos no mesmo texto", () => {
    const indices = new Set(Array.from({ length: 10 }, (_, i) => indiceDoDesafio(`2026-11-${String(i + 1).padStart(2, "0")}`, 5)));
    expect(indices.size).toBeGreaterThan(1);
  });
});
