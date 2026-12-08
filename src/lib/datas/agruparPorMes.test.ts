import { describe, expect, it } from "vitest";
import { agruparPorMes } from "./agruparPorMes";

describe("agruparPorMes (Histórico da ficha, Notion 07/12/2026)", () => {
  it("um grupo por mês, na ordem da lista, com o mês por extenso", () => {
    const itens = [
      { id: "a", em: new Date("2026-12-03T15:00:00Z") },
      { id: "b", em: new Date("2026-12-01T12:00:00Z") },
      { id: "c", em: new Date("2026-11-20T12:00:00Z") },
    ];
    const grupos = agruparPorMes(itens, (i) => i.em);
    expect(grupos.map((g) => [g.chave, g.rotulo, g.itens.map((i) => i.id)])).toEqual([
      ["2026-12", "Dezembro de 2026", ["a", "b"]],
      ["2026-11", "Novembro de 2026", ["c"]],
    ]);
  });

  it("o mês é o de São Paulo: 1º de dezembro às 01h UTC ainda é novembro", () => {
    expect(agruparPorMes([new Date("2026-12-01T01:00:00Z")], (d) => d)[0].chave).toBe("2026-11");
  });

  it("lista vazia, nenhum grupo", () => {
    expect(agruparPorMes([], (d: Date) => d)).toEqual([]);
  });
});
