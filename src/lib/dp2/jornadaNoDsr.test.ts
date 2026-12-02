import { describe, expect, it } from "vitest";
import { diasDoMes } from "./calendario";
import { descansoDaJornada } from "@/lib/empresas/jornada";

// A jornada da empresa no DSR (02/12/2026, FUN-968): o dia de segunda a sexta
// em que a empresa não trabalha entra como descanso, do mesmo jeito que o
// sábado do parâmetro "sábado é descanso", e sai dos dias úteis (também do
// vale-transporte, que usa os mesmos dias úteis). Domingo e feriado continuam
// descanso. Sem jornada, nada muda.
//
// Dezembro de 2026: 31 dias, quatro domingos (6, 13, 20, 27), Natal numa sexta
// (25), quatro sábados (5, 12, 19, 26) e quatro sextas (4, 11, 18, 25).

describe("o DSR com a jornada da empresa", () => {
  it("sem jornada (seg–sex ou nada gravado), o mês de sempre", () => {
    const deSempre = diasDoMes(2026, 12);
    expect(deSempre).toMatchObject({ diasUteis: 26, diasDeDescanso: 5 });
    expect(diasDoMes(2026, 12, [], { descansoDaJornada: descansoDaJornada(null) })).toEqual(deSempre);
    expect(diasDoMes(2026, 12, [], { descansoDaJornada: descansoDaJornada("1,2,3,4,5") })).toEqual(deSempre);
    expect(diasDoMes(2026, 12, [], { descansoDaJornada: [] })).toEqual(deSempre);
  });

  it("de segunda a quinta: as sextas viram descanso (o Natal, que já era, não conta duas vezes)", () => {
    const r = diasDoMes(2026, 12, [], { descansoDaJornada: descansoDaJornada("1,2,3,4") });
    expect(r).toMatchObject({ diasUteis: 23, diasDeDescanso: 8 });
    // O sábado continua útil: ele é do parâmetro do DP, não da jornada.
    expect(r.diasUteis + r.diasDeDescanso).toBe(31);
  });

  it("junto com o sábado do parâmetro", () => {
    const r = diasDoMes(2026, 12, [], { sabadoDescanso: true, descansoDaJornada: descansoDaJornada("1,2,3,4") });
    expect(r).toMatchObject({ diasUteis: 19, diasDeDescanso: 12 });
  });

  it("o dia da jornada entra do mesmo jeito que o sábado do parâmetro", () => {
    expect(diasDoMes(2026, 12, [], { descansoDaJornada: [6] })).toEqual(diasDoMes(2026, 12, [], { sabadoDescanso: true }));
  });

  it("de terça a sábado: as segundas viram descanso, o sábado segue útil", () => {
    // Segundas de dezembro/2026: 7, 14, 21, 28.
    expect(diasDoMes(2026, 12, [], { descansoDaJornada: descansoDaJornada("2,3,4,5,6") })).toMatchObject({ diasUteis: 22, diasDeDescanso: 9 });
  });

  it("feriado local também continua descanso", () => {
    const r = diasDoMes(2026, 12, ["2026-12-08"], { descansoDaJornada: descansoDaJornada("1,2,3,4") });
    expect(r).toMatchObject({ diasUteis: 22, diasDeDescanso: 9 });
    expect(r.feriados).toContain("2026-12-08");
  });
});
