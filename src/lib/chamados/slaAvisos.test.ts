import { describe, expect, it } from "vitest";
import { avisosDoCiclo, minutosUteisEntre, somarMinutosUteis } from "./sla";

// Brasília é UTC-3: 08:00 em Brasília = 11:00 UTC.
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);

describe("prazo dos chamados com os feriados e os avisos (02/12/2026, funcionalidade-980)", () => {
  it("o feriado do escritório não conta como dia útil", () => {
    // Quinta 03/12/2026, 17:00 + 2 h: sem feriado, sexta 09:00; com sexta feriado, segunda 07/12 09:00.
    const inicio = br("2026-12-03", "17:00");
    expect(somarMinutosUteis(inicio, 120).toISOString()).toBe(br("2026-12-04", "09:00").toISOString());
    expect(somarMinutosUteis(inicio, 120, new Set(["2026-12-04"])).toISOString()).toBe(br("2026-12-07", "09:00").toISOString());
    expect(minutosUteisEntre(br("2026-12-03", "17:00"), br("2026-12-07", "09:00"), new Set(["2026-12-04"]))).toBe(120);
  });

  it("sem feriado, o calendário segue o de antes", () => {
    const inicio = br("2026-12-02", "10:00");
    expect(somarMinutosUteis(inicio, 60).toISOString()).toBe(somarMinutosUteis(inicio, 60, new Set()).toISOString());
  });

  it("avisa a 75% e no vencimento, da primeira resposta e da resolução", () => {
    const ciclo = { openedAt: new Date("2026-12-02T12:00:00Z"), firstResponseDueAt: new Date("2026-12-02T16:00:00Z"), resolutionDueAt: new Date("2026-12-03T12:00:00Z"), firstResponseAt: null };
    expect(avisosDoCiclo(ciclo, new Date("2026-12-02T13:00:00Z"))).toEqual([]);
    expect(avisosDoCiclo(ciclo, new Date("2026-12-02T15:00:00Z"))).toEqual(["resposta_75"]);
    expect(avisosDoCiclo(ciclo, new Date("2026-12-02T16:30:00Z"))).toEqual(["resposta"]);
    expect(avisosDoCiclo(ciclo, new Date("2026-12-03T06:00:00Z"))).toEqual(["resposta", "resolucao_75"]);
    expect(avisosDoCiclo({ ...ciclo, firstResponseAt: new Date("2026-12-02T14:00:00Z") }, new Date("2026-12-03T13:00:00Z"))).toEqual(["resolucao"]);
  });
});
