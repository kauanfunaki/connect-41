import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Secao } from "./Secao";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const html = (props: Partial<Omit<React.ComponentProps<typeof Secao>, "children">> = {}) =>
  renderToStaticMarkup(
    React.createElement(
      Secao,
      // O filho vai como argumento (react/no-children-prop); o tipo pede children nas props.
      { titulo: "Colaboradores", ...props } as React.ComponentProps<typeof Secao>,
      React.createElement("p", null, "lista")
    )
  );

describe("Secao do DP 2 — a contagem ao lado do título (melhoria-975)", () => {
  it("com contagem, o título fica só com o nome e o número vai no contador ao lado", () => {
    const h = html({ contagem: 3 });
    expect(h).toContain(">Colaboradores</h2>");
    expect(h).toMatch(/<\/h2><span[^>]*><span[^>]*>3<\/span><\/span>/);
    expect(h).not.toContain("(es)");
  });

  it("sem contagem, não há contador", () => {
    expect(html()).not.toMatch(/<\/h2><span/);
  });

  it("contagem zero aparece como 0", () => {
    expect(html({ contagem: 0 })).toMatch(/<\/h2><span[^>]*><span[^>]*>0<\/span><\/span>/);
  });
});
