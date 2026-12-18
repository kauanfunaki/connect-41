import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", { href: p.href, className: p.className }, p.children) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/lista",
  useSearchParams: () => new URLSearchParams(),
}));

const { TabelaDeDados, filtrarPelaBusca, textoParaBusca } = await import("./TabelaDeDados");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const h = React.createElement;
const linhas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `l${i + 1}`, celulas: [`Conta ${i + 1}`, `R$ ${i + 1},00`] }));
const render = (props: Partial<Parameters<typeof TabelaDeDados>[0]>) => renderToStaticMarkup(h(TabelaDeDados, { colunas: ["Conta", "Valor"], linhas: linhas(3), ...props }));

// A casca "colunas + linhas" de dado lido (18/12/2026, MEL-1473, lote 3).
describe("TabelaDeDados", () => {
  it("desenha o cabeçalho e as linhas, centralizadas, com o valor em algarismos de mesma largura", () => {
    const m = render({});
    expect(m).toContain('<th scope="col" class="px-3 align-middle">Conta</th>');
    expect(m).toContain('<th scope="col" class="px-3 align-middle">Valor</th>');
    expect(m).toContain("Conta 1");
    expect(m).toContain("Conta 3");
    expect(m).toContain('<td class="px-3 align-middle text-fg tabular-nums">R$ 2,00</td>');
    expect(m).toContain('<td class="px-3 align-middle text-fg">Conta 2</td>');
    // No celular, cada linha vira cartão; no computador, a tabela no padrão.
    expect(m).toContain("md:hidden");
    expect(m).toContain("c41-tabela");
    // Sem barra e com uma página só: nem casco nem paginação.
    expect(m).not.toContain("c41-casco");
    expect(m).not.toContain("Paginação");
  });

  it("com busca, entra no casco com a busca e a contagem na barra", () => {
    const m = render({ busca: { placeholder: "Conta ou valor" }, rotulo: { um: "conta", varios: "contas" } });
    expect(m).toContain("c41-casco");
    expect(m).toContain('type="search"');
    expect(m).toContain('placeholder="Conta ou valor"');
    expect(m).toContain("3 contas");
  });

  it("a busca filtra pelo texto de qualquer célula, sem diferença de maiúsculas", () => {
    const todas = [
      { id: "a", celulas: ["Banco do Exemplo", h("span", { key: "v", className: "tabular-nums" }, "R$ 10,00")] },
      { id: "b", celulas: ["Caixa", h("strong", { key: "v" }, h("em", null, "Fornecedor Modelo"))] },
    ];
    expect(filtrarPelaBusca(todas, "banco").map((l) => l.id)).toEqual(["a"]);
    expect(filtrarPelaBusca(todas, "  MODELO ").map((l) => l.id)).toEqual(["b"]);
    expect(filtrarPelaBusca(todas, "10,00").map((l) => l.id)).toEqual(["a"]);
    expect(filtrarPelaBusca(todas, "")).toBe(todas);
    expect(textoParaBusca(["a", 1, null, h("b", null, "c")])).toBe("a 1  c");
  });

  it("de 50 em 50: a primeira página e o Pagination local embaixo", () => {
    const m = render({ linhas: linhas(60) });
    expect(m).toContain("Conta 50<");
    expect(m).not.toContain("Conta 51<");
    expect(m).toContain('aria-label="Paginação"');
    expect(m).toContain(">1</strong> de 2 · 60 registros");
    expect(m).not.toContain("<a ");
  });

  it("a página 2 traz as linhas de 51 em diante (página no endereço)", () => {
    const m = render({ linhas: linhas(60), paginaNoEndereco: { atual: 2, buildHref: (p: number) => `/lista?pagina=${p}` } });
    expect(m).not.toContain("Conta 50<");
    expect(m).toContain("Conta 51<");
    expect(m).toContain("Conta 60<");
    expect(m).toContain(">2</strong> de 2");
    expect(m).toContain('href="/lista?pagina=1"');
  });

  it("mostrar-mais: desenha o lote e oferece o resto, sem paginação", () => {
    const m = render({ linhas: linhas(250), paginacao: "mostrar-mais", porPagina: 200 });
    expect(m).toContain("Conta 200<");
    expect(m).not.toContain("Conta 201<");
    expect(m).toContain("Mostrando 200 de 250 linhas.");
    expect(m).toContain("Mostrar mais 50");
    expect(m).not.toContain("Paginação");
  });

  it("marca a linha aberta e alinha no alto quando pedido", () => {
    const m = render({ linhas: [{ id: "a", celulas: ["A", "1"], marcada: true }, { id: "b", celulas: ["B", "2"] }], alinhamento: "topo", noCelular: "rolar" });
    expect(m).toContain('<tr aria-current="true" class="border-b border-border-soft bg-brand-subtle">');
    expect(m).toContain("align-top");
    expect(m).not.toContain("md:hidden");
  });

  it("vazia: o EmptyState solto (a moldura é a de fora), ou com a borda da tabela", () => {
    const solto = render({ linhas: [], vazio: "Nada aqui." });
    expect(solto.startsWith('<div class="c41-vazio')).toBe(true);
    expect(solto).toContain("Nada aqui.");
    expect(solto).not.toContain("<table");

    const comMoldura = render({ linhas: [], vazioComMoldura: true });
    expect(comMoldura.startsWith('<div class="rounded-lg border border-border bg-surface"><div class="c41-vazio')).toBe(true);
  });

  it("vazia com barra: o EmptyState é filho direto do casco, e a busca continua à vista", () => {
    const m = render({ linhas: [], busca: {} });
    expect(m).toContain('type="search"');
    expect(m).toMatch(/c41-casco-barra[\s\S]*<\/div><div class="c41-vazio/);
    expect(m).toContain("0 registros");
  });
});
