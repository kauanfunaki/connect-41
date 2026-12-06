import { describe, expect, it } from "vitest";
import {
  ajusteDaRegra,
  dataCurta,
  dataNoMes,
  lerNovoGatilhoPorData,
  lerRegraDaData,
  ocorrenciaDevida,
  proximasDatas,
  quandoDaRegra,
  tituloDaOcorrencia,
  type RegraDaData,
} from "./gatilhoPorData";

const SEM_FERIADO = new Set<string>();
const dia10 = (ajuste: "ADIA" | "ANTECIPA" | "MANTEM" = "ADIA") => ({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 10, ajuste }) as const;

describe("lerRegraDaData", () => {
  it("lê as quatro formas", () => {
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: "10", ajuste: "ADIA" })).toEqual({ ok: true, dados: dia10() });
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "DIA_UTIL", dia: 5 })).toEqual({ ok: true, dados: { frequencia: "MENSAL", regra: "DIA_UTIL", dia: 5 } });
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" })).toEqual({ ok: true, dados: { frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" } });
    expect(lerRegraDaData({ frequencia: "SEMANAL", diaDaSemana: 0 })).toEqual({ ok: true, dados: { frequencia: "SEMANAL", diaDaSemana: 0, ajuste: "ADIA" } });
  });

  it("recusa o que não fecha, com a frase da tela", () => {
    expect(lerRegraDaData(null)).toEqual({ ok: false, erro: "Escolha se repete todo mês ou toda semana." });
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 32 })).toMatchObject({ ok: false });
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "DIA_UTIL", dia: 0 })).toMatchObject({ ok: false });
    expect(lerRegraDaData({ frequencia: "SEMANAL", diaDaSemana: 7 })).toMatchObject({ ok: false });
    expect(lerRegraDaData({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 2.5 })).toMatchObject({ ok: false });
  });
});

describe("lerNovoGatilhoPorData", () => {
  it("pede o título e aceita o resto vazio", () => {
    expect(lerNovoGatilhoPorData({ regra: dia10(), titulo: "  " })).toEqual({ ok: false, erro: "Dê um título para a tarefa." });
    expect(lerNovoGatilhoPorData({ regra: dia10(), titulo: " Conciliação — {mês} ", stageId: "", modeloId: null })).toEqual({
      ok: true,
      dados: { regra: dia10(), titulo: "Conciliação — {mês}", modeloId: null, stageId: null, responsavelId: null },
    });
    expect(lerNovoGatilhoPorData({ titulo: "x" })).toMatchObject({ ok: false });
  });
});

describe("dataNoMes", () => {
  it("dia fixo: no dia útil, o próprio dia", () => {
    expect(dataNoMes(dia10(), 2026, 12, SEM_FERIADO)).toBe("2026-12-10");
  });

  it("dia fixo no domingo: adia, antecipa ou mantém", () => {
    // 10/01/2027 é domingo.
    expect(dataNoMes(dia10("ADIA"), 2027, 1, SEM_FERIADO)).toBe("2027-01-11");
    expect(dataNoMes(dia10("ANTECIPA"), 2027, 1, SEM_FERIADO)).toBe("2027-01-08");
    expect(dataNoMes(dia10("MANTEM"), 2027, 1, SEM_FERIADO)).toBe("2027-01-10");
  });

  it("dia fixo no feriado também adia", () => {
    expect(dataNoMes(dia10(), 2026, 12, new Set(["2026-12-10"]))).toBe("2026-12-11");
  });

  it("dia que o mês não tem vira o último dia do mês", () => {
    // 28/02/2027 é domingo: o 31 vira 28 e adia para segunda, 01/03.
    expect(dataNoMes({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 31, ajuste: "ADIA" }, 2027, 2, SEM_FERIADO)).toBe("2027-03-01");
    expect(dataNoMes({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 31, ajuste: "MANTEM" }, 2027, 2, SEM_FERIADO)).toBe("2027-02-28");
  });

  it("N-ésimo dia útil pula o fim de semana e o feriado", () => {
    // Dezembro de 2026 começa numa terça: 1, 2, 3, 4 e 7.
    expect(dataNoMes({ frequencia: "MENSAL", regra: "DIA_UTIL", dia: 5 }, 2026, 12, SEM_FERIADO)).toBe("2026-12-07");
    expect(dataNoMes({ frequencia: "MENSAL", regra: "DIA_UTIL", dia: 5 }, 2026, 12, new Set(["2026-12-02"]))).toBe("2026-12-08");
  });

  it("último dia útil do mês", () => {
    expect(dataNoMes({ frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" }, 2026, 12, SEM_FERIADO)).toBe("2026-12-31");
    expect(dataNoMes({ frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" }, 2026, 12, new Set(["2026-12-31"]))).toBe("2026-12-30");
  });
});

describe("ocorrenciaDevida", () => {
  it("abre no dia, e não antes", () => {
    expect(ocorrenciaDevida(dia10(), "2026-12-10", "2026-12-01", SEM_FERIADO)).toBe("2026-12-10");
    expect(ocorrenciaDevida(dia10(), "2026-12-09", "2026-12-01", SEM_FERIADO)).toBeNull();
  });

  it("um dia sem passada do agendador não perde a tarefa", () => {
    expect(ocorrenciaDevida(dia10(), "2026-12-12", "2026-12-01", SEM_FERIADO)).toBe("2026-12-10");
  });

  it("ligar o gatilho não despeja a data que já passou", () => {
    expect(ocorrenciaDevida(dia10(), "2026-12-12", "2026-12-11", SEM_FERIADO)).toBeNull();
  });

  it("a do mês que vem, antecipada, cai ainda neste", () => {
    // 01/11/2026 é domingo: antecipa para sexta, 30/10.
    const dia1: RegraDaData = { frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 1, ajuste: "ANTECIPA" };
    expect(ocorrenciaDevida(dia1, "2026-10-30", "2026-10-02", SEM_FERIADO)).toBe("2026-10-30");
  });

  it("toda semana", () => {
    const segunda: RegraDaData = { frequencia: "SEMANAL", diaDaSemana: 0, ajuste: "ADIA" };
    // 06/12/2026 é domingo; a segunda dessa semana foi 30/11.
    expect(ocorrenciaDevida(segunda, "2026-12-06", "2026-11-25", SEM_FERIADO)).toBe("2026-11-30");
    expect(ocorrenciaDevida(segunda, "2026-12-06", "2026-12-01", SEM_FERIADO)).toBeNull();
    expect(ocorrenciaDevida(segunda, "2026-12-07", "2026-12-01", SEM_FERIADO)).toBe("2026-12-07");
  });
});

describe("proximasDatas", () => {
  it("as duas próximas, para a tela conferir", () => {
    expect(proximasDatas(dia10(), "2026-12-06", SEM_FERIADO)).toEqual(["2026-12-10", "2027-01-11"]);
    expect(proximasDatas({ frequencia: "SEMANAL", diaDaSemana: 2, ajuste: "ADIA" }, "2026-12-06", SEM_FERIADO, 3)).toEqual(["2026-12-09", "2026-12-16", "2026-12-23"]);
  });

  it("hoje conta", () => {
    expect(proximasDatas(dia10(), "2026-12-10", SEM_FERIADO, 1)).toEqual(["2026-12-10"]);
  });
});

describe("textos", () => {
  it("a regra em palavras", () => {
    expect(quandoDaRegra(dia10())).toBe("Todo dia 10");
    expect(quandoDaRegra({ frequencia: "MENSAL", regra: "DIA_UTIL", dia: 5 })).toBe("Todo 5º dia útil do mês");
    expect(quandoDaRegra({ frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" })).toBe("Todo último dia útil do mês");
    expect(quandoDaRegra({ frequencia: "SEMANAL", diaDaSemana: 0, ajuste: "ADIA" })).toBe("Toda segunda");
    expect(quandoDaRegra({ frequencia: "SEMANAL", diaDaSemana: 5, ajuste: "ADIA" })).toBe("Todo sábado");
    expect(ajusteDaRegra(dia10())).toBe("adia para o dia útil");
    expect(ajusteDaRegra({ frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" })).toBeNull();
  });

  it("a data curta com o dia da semana", () => {
    expect(dataCurta("2027-01-11")).toBe("11/01 (seg)");
  });

  it("o título troca as marcas pela ocorrência", () => {
    expect(tituloDaOcorrencia("Conciliação bancária — {mês}", "2026-12-10")).toBe("Conciliação bancária — 12/2026");
    expect(tituloDaOcorrencia("Conferir extratos de {data}", "2026-12-07")).toBe("Conferir extratos de 07/12/2026");
    expect(tituloDaOcorrencia("x".repeat(250), "2026-12-07")).toHaveLength(200);
  });
});
