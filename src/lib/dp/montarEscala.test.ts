import { describe, expect, it } from "vitest";
import { atalhosDaEscala, diasDaEscala, diasDoHorario, diasNoPeriodo, horarioDoDia, periodoPadraoDaEscala, textoDoHorario } from "./montarEscala";

// Montar a escala de uma vez (09/12/2026, MEL-1280, S1 e S2): os dias que a
// janela grava, o horário da Configuração da empresa e os atalhos da pílula.

const SEG_A_SEX = diasDoHorario("1111100");

describe("os dias da montagem", () => {
  it("o horário diz os dias da semana; sem horário, segunda a sexta", () => {
    expect(diasDoHorario("1111110")).toEqual([true, true, true, true, true, true, false]);
    expect(diasDoHorario(null)).toEqual(SEG_A_SEX);
    expect(diasDoHorario("x")).toEqual(SEG_A_SEX);
  });

  it("dia marcado é trabalho; o desmarcado só entra como folga quando pedido", () => {
    // 07/12/2026 é segunda; 13/12, domingo.
    const sem = diasDaEscala({ de: "2026-12-07", ate: "2026-12-13", dias: SEG_A_SEX, feriados: new Set(), lancarFolgas: false, noFeriado: "folga" });
    expect(sem.map((d) => d.data)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(sem.every((d) => !d.folga && !d.feriado)).toBe(true);
    const com = diasDaEscala({ de: "2026-12-07", ate: "2026-12-13", dias: SEG_A_SEX, feriados: new Set(), lancarFolgas: true, noFeriado: "folga" });
    expect(com).toHaveLength(7);
    expect(com.filter((d) => d.folga).map((d) => d.data)).toEqual(["2026-12-12", "2026-12-13"]);
  });

  it("o feriado do calendário vira folga marcada como feriado, ou trabalho marcado como feriado", () => {
    const feriados = new Set(["2026-12-08"]);
    const folga = diasDaEscala({ de: "2026-12-07", ate: "2026-12-09", dias: SEG_A_SEX, feriados, lancarFolgas: false, noFeriado: "folga" });
    expect(folga[1]).toEqual({ data: "2026-12-08", folga: true, feriado: true });
    const trabalha = diasDaEscala({ de: "2026-12-07", ate: "2026-12-09", dias: SEG_A_SEX, feriados, lancarFolgas: false, noFeriado: "trabalha" });
    expect(trabalha[1]).toEqual({ data: "2026-12-08", folga: false, feriado: true });
  });

  it("período invertido ou inválido não grava nada; o teto é de um trimestre", () => {
    expect(diasDaEscala({ de: "2026-12-10", ate: "2026-12-01", dias: SEG_A_SEX, feriados: new Set(), lancarFolgas: true, noFeriado: "folga" })).toEqual([]);
    expect(diasDaEscala({ de: "x", ate: "2026-12-01", dias: SEG_A_SEX, feriados: new Set(), lancarFolgas: true, noFeriado: "folga" })).toEqual([]);
    expect(diasDaEscala({ de: "2026-01-01", ate: "2026-12-31", dias: diasDoHorario("1111111"), feriados: new Set(), lancarFolgas: false, noFeriado: "folga" })).toHaveLength(93);
    expect(diasNoPeriodo("2026-12-01", "2026-12-31")).toBe(31);
    expect(diasNoPeriodo("2026-12-31", "2026-12-01")).toBe(0);
  });
});

describe("o horário na lista", () => {
  const horarios = [{ nome: "Comercial", entrada: "08:00", saida: "17:00" }];

  it("pelo nome do Horário de trabalho da empresa, pelas horas gravadas", () => {
    expect(horarioDoDia({ dayOff: false, startTime: "08:00", endTime: "17:00" }, horarios)).toBe("Comercial · 08:00–17:00");
    expect(horarioDoDia({ dayOff: false, startTime: "09:00", endTime: "18:00" }, horarios)).toBe("09:00–18:00");
  });

  it("folga, o turno antigo e o dia sem horário", () => {
    expect(horarioDoDia({ dayOff: true, startTime: "08:00", endTime: "17:00" }, horarios)).toBe("Folga");
    expect(horarioDoDia({ dayOff: false, startTime: null, endTime: null, shift: { name: "Turno A" } }, horarios)).toBe("Turno A");
    expect(horarioDoDia({ dayOff: false, startTime: null, endTime: null }, horarios)).toBe("Sem horário definido");
    expect(textoDoHorario("08:00", null)).toBe("");
  });
});

describe("a pílula de período da escala", () => {
  it("abre nos próximos 30 dias, que é um dos atalhos", () => {
    const padrao = periodoPadraoDaEscala("2026-12-09");
    expect(padrao).toEqual({ de: "2026-12-09", ate: "2027-01-07" });
    const atalhos = atalhosDaEscala("2026-12-09");
    expect(atalhos.find((a) => a.rotulo === "Próximos 30 dias")).toEqual({ rotulo: "Próximos 30 dias", ...padrao });
    expect(atalhos.find((a) => a.rotulo === "Próximo mês")).toEqual({ rotulo: "Próximo mês", de: "2027-01-01", ate: "2027-01-31" });
  });
});
