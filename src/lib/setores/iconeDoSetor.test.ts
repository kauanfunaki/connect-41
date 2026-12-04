import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SECTORS } from "@/lib/sector-constants";
import { DESENHO_DO_ICONE, SimboloDoSetor } from "@/components/shared/SimboloDoSetor";
import { ICONES_DO_SETOR, ICONE_GENERICO, ICONE_PADRAO_DO_SETOR, ehIconeDoSetor, iconeDoSetor } from "./iconeDoSetor";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// O símbolo do setor (04/12/2026, MEL-1061, ponto 16 · A).
describe("iconeDoSetor", () => {
  it("o escolhido vale; sem ele, o padrão do código; setor novo, o genérico", () => {
    expect(iconeDoSetor({ code: "bpo", icon: "calculadora" })).toBe("calculadora");
    expect(iconeDoSetor({ code: "bpo", icon: null })).toBe("prancheta-lista");
    expect(iconeDoSetor({ code: "marketing" })).toBe(ICONE_GENERICO);
  });

  it("chave que não existe cai no padrão, como se não houvesse", () => {
    expect(iconeDoSetor({ code: "tech", icon: "foguete" })).toBe("colunas");
    expect(ehIconeDoSetor("foguete")).toBe(false);
    expect(ehIconeDoSetor(42)).toBe(false);
  });

  it("todo setor padrão tem ícone próprio, e todo ícone tem desenho", () => {
    for (const s of DEFAULT_SECTORS) expect(ICONE_PADRAO_DO_SETOR[s.code], s.code).toBeDefined();
    for (const { chave } of ICONES_DO_SETOR) expect(DESENHO_DO_ICONE[chave], chave).toBeDefined();
    const chaves = ICONES_DO_SETOR.map((i) => i.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it("cabe na coluna do banco (VARCHAR 40)", () => {
    for (const { chave } of ICONES_DO_SETOR) expect(chave.length).toBeLessThanOrEqual(40);
  });
});

describe("SimboloDoSetor", () => {
  it("o ícone na cor do setor, decorativo, num quadrado do tamanho pedido", () => {
    const h = renderToStaticMarkup(React.createElement(SimboloDoSetor, { setor: { code: "bpo" }, cor: "#B7791F", tamanho: "lg" }));
    expect(h).toContain("c41-simbolo-do-setor");
    expect(h).toContain("--c41-cor-do-setor:#B7791F");
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain("size-10");
    expect(h).toContain("lucide-clipboard-list");
  });
});
