import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));

const { AbasDeLink } = await import("./AbasDeLink");
const { Tabs } = await import("./Tabs");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A aba desabilitada e a dica por aba (02/12/2026, melhoria-994).
describe("abas desabilitadas e com dica", () => {
  it("AbasDeLink: a desabilitada não tem link, fica apagada e leva a dica", () => {
    const h = renderToStaticMarkup(
      React.createElement(AbasDeLink, {
        ativa: "a",
        abas: [
          { chave: "a", rotulo: "Aberta", href: "/a", icone: null, dica: "O que chegou" },
          { chave: "b", rotulo: "Fechada", href: "/b", icone: null, desabilitada: true, dica: "Só com a conversa aberta" },
        ],
      }),
    );
    expect(h).toContain('href="/a"');
    expect(h).toContain('data-dica="O que chegou"');
    expect(h).not.toContain('href="/b"');
    expect(h).toContain('aria-disabled="true"');
    expect(h).toContain('data-dica="Só com a conversa aberta"');
    expect(h).toContain("cursor-not-allowed");
  });

  it("Tabs: a desabilitada tem aria-disabled e a dica", () => {
    const h = renderToStaticMarkup(
      React.createElement(Tabs, {
        active: "a",
        onChange: () => {},
        tabs: [
          { key: "a", label: "Responder", icon: null },
          { key: "b", label: "Nota", icon: null, disabled: true, dica: "Notas só para a equipe" },
        ],
      }),
    );
    expect(h).toContain('aria-disabled="true"');
    expect(h).toContain('data-dica="Notas só para a equipe"');
  });

  // O nome da fileira (03/12/2026, melhoria-995): a caixa de escrever do
  // Atendimento era anunciada como "Tipo de mensagem" e perdeu isso ao passar à Tabs.
  it("Tabs: o aria-label vai na fileira, e sem ele a fileira fica sem nome", () => {
    const tabs = [{ key: "a", label: "Responder", icon: null }];
    const com = renderToStaticMarkup(React.createElement(Tabs, { active: "a", onChange: () => {}, tabs, "aria-label": "Tipo de mensagem" }));
    expect(com).toContain('role="tablist" aria-label="Tipo de mensagem"');
    const sem = renderToStaticMarkup(React.createElement(Tabs, { active: "a", onChange: () => {}, tabs }));
    expect(sem).not.toContain("aria-label=");
  });
});
