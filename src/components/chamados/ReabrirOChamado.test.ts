import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ReabrirOChamado } from "./ReabrirOChamado";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const html = (extra: Partial<React.ComponentProps<typeof ReabrirOChamado>> = {}) => renderToStaticMarkup(React.createElement(ReabrirOChamado, {
  fechado: false, salvando: false, erro: "", onReabrir: () => {}, onFechar: () => {}, ...extra,
}));

describe("ReabrirOChamado — reabrir pela equipe (FUN-1008)", () => {
  it("oferece os quatro motivos, nenhum escolhido, e Reabrir travado até escolher", () => {
    const h = html();
    for (const m of ["A solução não resolveu", "Faltou parte do pedido", "Concluído por engano", "Outro"]) expect(h).toContain(m);
    expect(h).not.toMatch(/checked=""/);
    expect(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>[\s\S]*?Reabrir/.test(h)).toBe(true);
    // O texto só aparece com "Outro".
    expect(h).not.toContain("Conte o motivo");
  });
  it("diz quando o chamado já foi fechado", () => {
    expect(html({ fechado: true })).toContain("O chamado já foi fechado.");
    expect(html()).not.toContain("já foi fechado");
  });
});
