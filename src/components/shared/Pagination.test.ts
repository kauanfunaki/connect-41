import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", { href: p.href, className: p.className }, p.children) }));

const { Pagination } = await import("./Pagination");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

/** Os botões que o `Pagination` devolve, com as props de cada um (o `onClick` incluso). */
function botoes(no: React.ReactNode): { props: Record<string, unknown> }[] {
  if (!React.isValidElement<{ children?: React.ReactNode }>(no)) return Array.isArray(no) ? no.flatMap(botoes) : [];
  const filhos = React.Children.toArray(no.props.children).flatMap(botoes);
  const ehBotao = typeof no.type === "function" && (no.type as { name?: string }).name === "Button";
  return ehBotao ? [no as unknown as { props: Record<string, unknown> }, ...filhos] : filhos;
}

// Os dois modos do Pagination (18/12/2026, MEL-1473, lote 3).
describe("Pagination", () => {
  it("pelo endereço: os botões são links para a página de antes e a de depois", () => {
    const h = renderToStaticMarkup(React.createElement(Pagination, { page: 2, totalPages: 3, total: 120, rotulo: "empresas", buildHref: (p: number) => `/lista?pagina=${p}` }));
    expect(h).toContain('aria-label="Paginação"');
    expect(h).toContain("Página <strong");
    expect(h).toContain(">2</strong> de 3 · 120 empresas");
    expect(h).toContain('href="/lista?pagina=1"');
    expect(h).toContain('href="/lista?pagina=3"');
  });

  it("pelo endereço: na última página o Próxima fica desabilitado", () => {
    const h = renderToStaticMarkup(React.createElement(Pagination, { page: 3, totalPages: 3, buildHref: (p: number) => `/lista?pagina=${p}` }));
    expect(h).toContain('href="/lista?pagina=2"');
    expect(h).not.toContain("pagina=4");
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Próxima/);
  });

  it("local: os botões são <button> e chamam o aoMudar com a página", () => {
    const aoMudar = vi.fn();
    const props = { page: 2, totalPages: 4, total: 180, rotulo: "lançamentos", aoMudar };
    const h = renderToStaticMarkup(React.createElement(Pagination, props));
    expect(h).not.toContain("<a ");
    expect(h).toContain(">2</strong> de 4 · 180 lançamentos");
    expect(h.match(/<button/g)).toHaveLength(2);

    const [anterior, proxima] = botoes(Pagination(props));
    (anterior.props.onClick as () => void)();
    (proxima.props.onClick as () => void)();
    expect(aoMudar.mock.calls).toEqual([[1], [3]]);
  });

  it("local: na primeira página o Anterior não chama nada", () => {
    const aoMudar = vi.fn();
    const [anterior] = botoes(Pagination({ page: 1, totalPages: 2, aoMudar }));
    expect(anterior.props.disabled).toBe(true);
    expect(anterior.props.onClick).toBeUndefined();
  });

  it("compacta: texto de ajuda, botões xs e sem a margem de cima", () => {
    const h = renderToStaticMarkup(React.createElement(Pagination, { page: 1, totalPages: 2, aoMudar: () => {}, compacta: true, rotuloDaNavegacao: "Páginas: extrato" }));
    expect(h).toContain('aria-label="Páginas: extrato"');
    expect(h).toContain("text-helper");
    expect(h).not.toContain("mt-4");
  });

  it("com uma página só, não desenha nada (nos dois modos)", () => {
    expect(renderToStaticMarkup(React.createElement(Pagination, { page: 1, totalPages: 1, buildHref: () => "/x" }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(Pagination, { page: 1, totalPages: 1, aoMudar: () => {} }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(Pagination, { page: 1, temProxima: false, aoMudar: () => {} }))).toBe("");
  });

  it("sem a última página, vale o temProxima e o texto não diz \"de N\"", () => {
    const h = renderToStaticMarkup(React.createElement(Pagination, { page: 1, temProxima: true, buildHref: (p: number) => `/a?p=${p}` }));
    expect(h).toContain(">1</strong></span>");
    expect(h).toContain('href="/a?p=2"');
  });
});
