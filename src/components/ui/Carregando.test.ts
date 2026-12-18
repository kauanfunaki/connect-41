import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { Carregando } = await import("./Carregando");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// O "Carregando…" da tela (18/12/2026, MEL-1473, lote 3).
describe("Carregando", () => {
  it("na linha: a frase com role=status, sem giro", () => {
    const h = renderToStaticMarkup(React.createElement(Carregando, null, "Carregando o acervo…"));
    expect(h).toBe('<p role="status" aria-live="polite" class="text-ui text-fg-secondary">Carregando o acervo…</p>');
  });

  it("no bloco: a caixa de apoio com o giro escondido do leitor de tela", () => {
    const h = renderToStaticMarkup(React.createElement(Carregando, Object.assign({ aparencia: "bloco" as const }, { children: "Lendo o arquivo." })));
    expect(h.startsWith('<div role="status" aria-live="polite" class="flex items-center gap-3 rounded-md border border-border bg-surface-2')).toBe(true);
    expect(h).toContain("animate-spin motion-reduce:animate-none");
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain("<span>Lendo o arquivo.</span>");
  });

  it("aceita classe de quem monta", () => {
    const h = renderToStaticMarkup(React.createElement(Carregando, Object.assign({ className: "py-6" }, { children: "x" })));
    expect(h).toContain('class="text-ui text-fg-secondary py-6"');
  });
});
