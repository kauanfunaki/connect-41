import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));

const { CartaoComAbas } = await import("./CartaoComAbas");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// O seletor da lista em abas no topo do cartão (06/12/2026, MEL-1143).
describe("CartaoComAbas", () => {
  const h = renderToStaticMarkup(
    React.createElement(
      CartaoComAbas,
      {
        "aria-label": "Tipo de acontecimento",
        ativa: "todos",
        abas: [
          { chave: "todos", rotulo: "Todos", href: "/feed", icone: null, contagem: 24 },
          { chave: "recorde", rotulo: "Recordes", href: "/feed?tipo=recorde", icone: null, contagem: 4 },
        ],
      },
      React.createElement("p", null, "a lista"),
    ),
  );

  it("as abas e o conteúdo ficam no mesmo cartão, com o nome para o leitor de tela", () => {
    expect(h.startsWith("<section")).toBe(true);
    expect(h).toContain('aria-label="Tipo de acontecimento"');
    expect(h).toContain("bg-surface border border-border rounded-lg");
    expect(h.indexOf("<nav")).toBeLessThan(h.indexOf("a lista"));
    expect(h.endsWith("</section>")).toBe(true);
  });

  it("a aba ativa e a contagem de cada aba", () => {
    expect(h).toContain('href="/feed" aria-current="page"');
    expect(h).toContain('href="/feed?tipo=recorde"');
    expect(h).toContain(">24<");
    expect(h).toContain(">4<");
  });
});
