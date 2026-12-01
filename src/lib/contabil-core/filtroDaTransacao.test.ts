import { describe, expect, it } from "vitest";
import { intervaloDeDatas, lerFiltroDaTransacao, paramsDoFiltro, temFiltro, valorDigitado } from "./filtroDaTransacao";

describe("valorDigitado", () => {
  it("aceita o valor como o contador digita", () => {
    expect(valorDigitado("150")).toBe("150");
    expect(valorDigitado("150,5")).toBe("150.5");
    expect(valorDigitado("1.234,56")).toBe("1234.56");
    expect(valorDigitado("1234.56")).toBe("1234.56");
    expect(valorDigitado("1.234")).toBe("1234");
    expect(valorDigitado("R$ 10,00")).toBe("10.00");
    expect(valorDigitado("007")).toBe("7");
  });
  it("ignora o que não é valor", () => {
    expect(valorDigitado("")).toBeNull();
    expect(valorDigitado("-150")).toBeNull();
    expect(valorDigitado("abc")).toBeNull();
    expect(valorDigitado("1,234,5")).toBeNull();
    expect(valorDigitado(undefined)).toBeNull();
  });
});

describe("lerFiltroDaTransacao", () => {
  it("lê os recortes válidos e descarta os inválidos", () => {
    const { filtro, erro } = lerFiltroDaTransacao({ dc: "D", de: "2026-11-01", ate: "2026-11-31", vmin: "10", vmax: "x" });
    expect(erro).toBeNull();
    expect(filtro).toEqual({ dc: "D", de: "2026-11-01", ate: null, valorMin: "10", valorMax: null });
    expect(lerFiltroDaTransacao({ dc: "X" }).filtro.dc).toBeNull();
  });
  it("período e faixa invertidos voltam com a frase", () => {
    expect(lerFiltroDaTransacao({ de: "2026-11-10", ate: "2026-11-01" }).erro).toMatch(/data inicial/);
    expect(lerFiltroDaTransacao({ vmin: "100", vmax: "99,99" }).erro).toMatch(/valor mínimo/);
    expect(lerFiltroDaTransacao({ vmin: "100", vmax: "100,00" }).erro).toBeNull();
    expect(lerFiltroDaTransacao({ vmin: "9", vmax: "10" }).erro).toBeNull();
  });
  it("vira parâmetros de URL e diz se há filtro", () => {
    const { filtro } = lerFiltroDaTransacao({ dc: "C", vmin: "1,5" });
    expect(paramsDoFiltro(filtro)).toEqual({ dc: "C", vmin: "1.5" });
    expect(temFiltro(filtro)).toBe(true);
    expect(temFiltro(lerFiltroDaTransacao({}).filtro)).toBe(false);
  });
});

describe("intervaloDeDatas", () => {
  it("a competência e o período se acumulam", () => {
    const r = intervaloDeDatas("2026-11", { de: "2026-11-10", ate: "2026-12-15" });
    expect(r.gte?.toISOString()).toBe("2026-11-10T00:00:00.000Z");
    expect(r.lte?.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(r.vazio).toBe(false);
  });
  it("sem cruzamento, vazio", () => {
    expect(intervaloDeDatas("2026-11", { de: "2026-12-01", ate: null }).vazio).toBe(true);
  });
  it("sem nada, sem limite", () => {
    expect(intervaloDeDatas(null, { de: null, ate: null })).toEqual({ vazio: false });
  });
});
