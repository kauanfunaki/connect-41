import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IDS_DAS_OCASIOES } from "@/lib/home/ocasioes";
import { IlustracaoDoDia } from "./IlustracaoDoDia";
import { ICONE_DA_OCASIAO } from "./CartaoDoDia";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// Toda ocasião da abertura do dia (src/lib/home/ocasioes.ts) tem a cena dela e
// o ícone do selo do cartão (07/12/2026, MEL-1188): uma ocasião nova sem os
// dois quebra aqui, e não só no tipo.
describe("cena e ícone de cada ocasião", () => {
  it.each(IDS_DAS_OCASIOES.map((id) => [id]))("%s", (id) => {
    const svg = renderToStaticMarkup(React.createElement(IlustracaoDoDia, { ocasiao: id }));
    expect(svg).toMatch(/^<svg viewBox="0 0 240 120" aria-hidden="true" focusable="false"[^>]*><g>/);
    // Sem texto dentro da cena: a frase da abertura diz o que é o dia.
    expect(svg).not.toMatch(/<text/);
    // Só as tintas da ilustração e o branco do traço, nada de cor fixa.
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(ICONE_DA_OCASIAO[id]).toBeTruthy();
  });

  it("as cenas são diferentes entre si", () => {
    const cenas = IDS_DAS_OCASIOES.map((id) => renderToStaticMarkup(React.createElement(IlustracaoDoDia, { ocasiao: id })));
    expect(new Set(cenas).size).toBe(cenas.length);
  });
});
