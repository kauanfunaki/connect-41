import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TabelaNoDesktop, TabelaPadrao } from "./ListaResponsiva";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A tabela padrão que não some no celular (02/12/2026, melhoria-993).
describe("TabelaPadrao", () => {
  it("tem o casco do Connect e rola de lado, sem esconder no celular", () => {
    const h = renderToStaticMarkup(React.createElement(TabelaPadrao, null, React.createElement("table")));
    expect(h).toContain("c41-tabela");
    expect(h).toContain("overflow-x-auto");
    expect(h).not.toContain("hidden");
  });

  it("o TabelaNoDesktop continua escondido no celular", () => {
    const h = renderToStaticMarkup(React.createElement(TabelaNoDesktop, { padrao: true } as React.ComponentProps<typeof TabelaNoDesktop>, React.createElement("table")));
    expect(h).toContain("hidden md:block");
  });
});
