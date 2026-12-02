import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { children: React.ReactNode }) => React.createElement("a", null, p.children) }));

import { BlocosDeConfiguracao, SecaoDeConfiguracao, paraId } from "./SecaoDeConfiguracao";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

type Props = React.ComponentProps<typeof SecaoDeConfiguracao>;
const html = (props: Partial<Props> = {}) =>
  renderToStaticMarkup(React.createElement(SecaoDeConfiguracao, { titulo: "Contabilista responsável", children: React.createElement("p", null, "campos"), ...props } as Props));

// O formato comum de configuração (02/12/2026, melhoria-974, decisão 55): um
// cartão por bloco, o título dentro e a explicação no "?". Eram duas colunas,
// com o parágrafo à esquerda.
describe("SecaoDeConfiguracao", () => {
  it("é um cartão (section) com o título dentro, ligado por aria-labelledby", () => {
    const h = html();
    expect(h).toMatch(/^<section class="bg-surface border border-border rounded-lg shadow-xs[^"]*p-5/);
    expect(h).toContain('aria-labelledby="secao-contabilista-responsavel-titulo"');
    expect(h).toMatch(/<h2 id="secao-contabilista-responsavel-titulo" class="text-card-title font-semibold text-fg">Contabilista responsável<\/h2>/);
    expect(h).toContain("campos");
  });

  it("a explicação vai no \"?\" (a dica do app), não num parágrafo", () => {
    const h = html({ descricao: "Quem assina o SPED das empresas sem contabilista próprio." });
    expect(h).toContain('data-dica="Quem assina o SPED das empresas sem contabilista próprio."');
    expect(h).toContain(">?</button>");
    expect(h).not.toContain("<p class=\"text-helper");
  });

  it("sem as duas colunas nem o ícone do formato antigo", () => {
    const h = html({ descricao: "x" });
    expect(h).not.toContain("lg:grid-cols-");
    expect(h).not.toContain("size-10");
  });

  it("com `id`, o id é o destino do link e o título deriva dele", () => {
    const h = html({ id: "aparencia-do-portal", titulo: "Aparência" });
    expect(h).toMatch(/^<section id="aparencia-do-portal"|<section[^>]*id="aparencia-do-portal"/);
    expect(h).toContain('id="aparencia-do-portal-titulo"');
  });

  it("a ação fica à direita do título", () => {
    const h = html({ acao: React.createElement("button", { type: "button" }, "Restaurar padrão") });
    expect(h.indexOf("Restaurar padrão")).toBeGreaterThan(h.indexOf("</h2>"));
    expect(h.indexOf("Restaurar padrão")).toBeLessThan(h.indexOf("campos"));
  });

  it("os blocos se empilham com o mesmo respiro", () => {
    expect(renderToStaticMarkup(React.createElement(BlocosDeConfiguracao, null, "x"))).toBe('<div class="flex flex-col gap-4">x</div>');
  });

  it("paraId tira acento e espaço", () => {
    expect(paraId("Médias de variáveis")).toBe("medias-de-variaveis");
    expect(paraId("Acesso de Super Admins")).toBe("acesso-de-super-admins");
  });
});
