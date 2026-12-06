import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { LinhaDeAjuste } = await import("./LinhaDeAjuste");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// O item da lista de ajustes (06/12/2026, MEL-1143).
describe("LinhaDeAjuste", () => {
  const linha = (ligado: boolean) =>
    renderToStaticMarkup(
      React.createElement(
        LinhaDeAjuste,
        { titulo: "Prêmio do pódio", dica: "Para o top 3 de cada teste.", ligado, aoMudar: () => {}, desligado: "Sem prêmio do pódio neste mês" },
        React.createElement("input", { id: "campo" }),
      ),
    );

  it("ligado: o interruptor marcado e o campo embaixo", () => {
    const h = linha(true);
    expect(h).toContain('role="switch"');
    expect(h).toContain('aria-checked="true"');
    expect(h).toContain('aria-label="Prêmio do pódio"');
    expect(h).toContain('id="campo"');
    expect(h).toContain('data-dica="Para o top 3 de cada teste."');
    expect(h).not.toContain("Sem prêmio do pódio neste mês");
  });

  it("desligado: sem o campo, com a linha que diz o que isso quer dizer", () => {
    const h = linha(false);
    expect(h).toContain('aria-checked="false"');
    expect(h).not.toContain('id="campo"');
    expect(h).toContain("Sem prêmio do pódio neste mês");
  });
});
