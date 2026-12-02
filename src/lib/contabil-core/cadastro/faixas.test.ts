import { describe, expect, it } from "vitest";
import { ordemDeExclusao, validarFaixas } from "./faixas";
import { classificarPorFaixa } from "./loteDoPlano";

describe("validarFaixas (o FaixasTipoConfig do original)", () => {
  it("aceita faixas de tipos diferentes sem sobreposição e normaliza o tipo", () => {
    const r = validarFaixas([
      { tipo: "Ativo", codigoDe: " 1 ", codigoAte: "1.999" },
      { tipo: "PL", codigoDe: "2.3", codigoAte: "2.3.99" },
    ]);
    expect(r).toEqual({
      ok: true,
      faixas: [
        { tipo: "ativo", codigoDe: "1", codigoAte: "1.999" },
        { tipo: "patrimonio_liquido", codigoDe: "2.3", codigoAte: "2.3.99" },
      ],
    });
  });

  it("lista vazia limpa as faixas", () => {
    expect(validarFaixas([])).toEqual({ ok: true, faixas: [] });
  });

  it("recusa tipo, código e ordem inválidos", () => {
    expect(validarFaixas([{ tipo: "banco", codigoDe: "1", codigoAte: "2" }]).ok).toBe(false);
    expect(validarFaixas([{ tipo: "ativo", codigoDe: "1.a", codigoAte: "2" }])).toMatchObject({ ok: false, erro: expect.stringContaining("Código inválido") });
    expect(validarFaixas([{ tipo: "ativo", codigoDe: "", codigoAte: "2" }]).ok).toBe(false);
    // "3.10" é maior que "3.9" como número, não como texto
    expect(validarFaixas([{ tipo: "custo", codigoDe: "3.10", codigoAte: "3.9" }])).toMatchObject({ ok: false, erro: expect.stringContaining("maior que o fim") });
    expect(validarFaixas("x").ok).toBe(false);
  });

  it("recusa sobreposição entre tipos, mas não dentro do mesmo tipo", () => {
    const cruzada = validarFaixas([
      { tipo: "receita", codigoDe: "3", codigoAte: "3.5" },
      { tipo: "despesa", codigoDe: "3.4", codigoAte: "4" },
    ]);
    expect(cruzada).toMatchObject({ ok: false, erro: expect.stringContaining("sobrepõe") });
    expect(
      validarFaixas([
        { tipo: "receita", codigoDe: "3", codigoAte: "3.5" },
        { tipo: "receita", codigoDe: "3.4", codigoAte: "3.9" },
      ]).ok,
    ).toBe(true);
  });

  it("o que salva é o que a importação usa", () => {
    const r = validarFaixas([{ tipo: "despesa", codigoDe: "4", codigoAte: "4.99" }]);
    if (!r.ok) throw new Error(r.erro);
    expect(classificarPorFaixa("4.2.01", r.faixas)).toBe("despesa");
    expect(classificarPorFaixa("5.1", r.faixas)).toBeNull();
  });
});

describe("ordemDeExclusao", () => {
  it("põe as filhas antes das mães", () => {
    const ordem = ordemDeExclusao([{ codigo: "1" }, { codigo: "1.1.01" }, { codigo: "1.1" }, { codigo: "2" }]).map((c) => c.codigo);
    expect(ordem).toEqual(["1.1.01", "1.1", "2", "1"]);
  });
});
