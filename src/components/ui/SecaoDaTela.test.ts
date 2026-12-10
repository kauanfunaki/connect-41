import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));

const { SecaoDaTela } = await import("./SecaoDaTela");
const { ParesRotuloValor } = await import("./ParesRotuloValor");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// As peças da receita "Detalhe ou configuração em seções" (10/12/2026, MEL-1322).
describe("SecaoDaTela", () => {
  it("é o Card em section, com o título h2 ligado pelo aria-labelledby", () => {
    const h = renderToStaticMarkup(
      React.createElement(SecaoDaTela, { id: "servico", titulo: "O serviço", descricao: "Como roda." }, React.createElement("p", null, "conteúdo")),
    );
    expect(h.startsWith("<section ")).toBe(true);
    expect(h).toContain('id="servico"');
    expect(h).toContain('aria-labelledby="servico-titulo"');
    expect(h).toContain("p-5");
    expect(h).toContain("space-y-4");
    expect(h).toContain("border border-border rounded-lg");
    expect(h).toContain('<h2 id="servico-titulo" class="text-card-title font-semibold text-fg">O serviço</h2>');
    expect(h).toContain('<p class="text-helper text-fg-muted">Como roda.</p>');
    expect(h).toContain("<p>conteúdo</p>");
  });

  it("sem id, o título ganha um id gerado e a section aponta para ele", () => {
    const h = renderToStaticMarkup(React.createElement(SecaoDaTela, { titulo: "Avisos" }));
    const [, alvo] = /aria-labelledby="([^"]+)"/.exec(h) ?? [];
    expect(alvo).toBeTruthy();
    expect(h).toContain(`<h2 id="${alvo}"`);
    expect(h).not.toContain("<p");
  });

  it("a ação fica na linha do título", () => {
    const h = renderToStaticMarkup(React.createElement(SecaoDaTela, { titulo: "Chave", acao: React.createElement("a", { href: "#" }, "Trocar") }));
    expect(h).toMatch(/<\/h2><\/div><div class="flex flex-wrap items-center gap-2"><a href="#">Trocar<\/a><\/div>/);
  });
});

describe("ParesRotuloValor", () => {
  it("ao lado: rótulo em caixa alta e valor, sem o par vazio", () => {
    const h = renderToStaticMarkup(
      React.createElement(ParesRotuloValor, {
        pares: [
          { rotulo: "Banco", valor: "4f2a91c3" },
          { rotulo: "MySQL", valor: null },
          { rotulo: "Tabelas", valor: 0 },
        ],
      }),
    );
    expect(h.startsWith('<dl class="grid grid-cols-[auto_1fr]')).toBe(true);
    expect(h).toContain('<dt class="c41-rotulo pt-0.5">Banco</dt><dd class="min-w-0 break-words text-fg">4f2a91c3</dd>');
    expect(h).not.toContain("MySQL");
    expect(h).toContain(">0</dd>");
  });

  it("em grade: rótulo em cima, e o par largo na linha inteira", () => {
    const h = renderToStaticMarkup(
      React.createElement(ParesRotuloValor, {
        disposicao: "grade",
        pares: [
          { rotulo: "Horário", valor: "03:15" },
          { rotulo: "Pastas", valor: "uploads", largo: true },
        ],
      }),
    );
    expect(h).toContain("sm:grid-cols-2 xl:grid-cols-3");
    expect(h).toContain('<div class="min-w-0"><dt class="text-helper text-fg-muted">Horário</dt>');
    expect(h).toContain('<div class="min-w-0 sm:col-span-2 xl:col-span-3"><dt class="text-helper text-fg-muted">Pastas</dt>');
  });
});
