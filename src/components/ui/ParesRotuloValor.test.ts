import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ParesRotuloValor, type ParRotuloValor } from "./ParesRotuloValor";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const desenhar = (pares: ParRotuloValor[], opcoes: Omit<React.ComponentProps<typeof ParesRotuloValor>, "pares"> = {}) =>
  renderToStaticMarkup(React.createElement(ParesRotuloValor, { pares, disposicao: "grade", ...opcoes }));

// O par das fichas, que era o InfoRow (18/12/2026, MEL-1473, lote 3). Os casos
// de antes (lado, grade, largo) estão em SecaoDaTela.test.ts.
describe("ParesRotuloValor na ficha (o antigo InfoRow)", () => {
  it("leitura: o valor no text-body, o rótulo text-helper em cima", () => {
    const h = desenhar([{ rotulo: "Horário", valor: "08h às 17h" }], { leitura: true });
    expect(h).toContain('<dt class="text-helper text-fg-muted">Horário</dt><dd class="mt-0.5 min-w-0 break-words text-fg text-body">08h às 17h</dd>');
  });

  it("sem leitura, o valor fica no nível denso da lista (sem text-body)", () => {
    expect(desenhar([{ rotulo: "A", valor: "b" }])).not.toContain("text-body");
  });

  it("vazio: o dado que falta mostra o traço; o false ainda tira o par", () => {
    const h = desenhar(
      [
        { rotulo: "Nulo", valor: null },
        { rotulo: "Indefinido", valor: undefined },
        { rotulo: "Em branco", valor: "" },
        { rotulo: "Escondido", valor: false },
        { rotulo: "Zero", valor: 0 },
      ],
      { vazio: "—" },
    );
    expect(h).toContain("Nulo</dt><dd");
    expect(h).toContain("Indefinido</dt><dd");
    expect(h).toContain("Em branco</dt><dd");
    expect(h.match(/>—<\/dd>/g)).toHaveLength(3);
    expect(h).not.toContain("Escondido");
    expect(h).toContain(">0</dd>");
  });

  it("sem vazio, o par sem valor continua saindo (como antes)", () => {
    const h = desenhar([{ rotulo: "Nulo", valor: null }, { rotulo: "Em branco", valor: "" }]);
    expect(h).not.toContain("Nulo");
    expect(h).toContain("Em branco</dt>");
  });

  it("mono e href no par", () => {
    const h = desenhar(
      [
        { rotulo: "CNPJ", valor: "00.000.000/0001-00", mono: true },
        { rotulo: "Site", valor: "exemplo.com.br", href: "https://exemplo.com.br" },
      ],
      { leitura: true },
    );
    expect(h).toContain('<dd class="mt-0.5 min-w-0 break-words text-fg text-body tnum">00.000.000/0001-00</dd>');
    expect(h).toContain('<a href="https://exemplo.com.br" target="_blank" rel="noopener noreferrer" class="text-brand hover:underline">exemplo.com.br</a>');
  });

  it("href sem valor não vira link: mostra o vazio", () => {
    const h = desenhar([{ rotulo: "Site", valor: null, href: "https://exemplo.com.br" }], { vazio: "—" });
    expect(h).not.toContain("<a ");
    expect(h).toContain(">—</dd>");
  });

  it("colunas troca a grade padrão; className do par ocupa colunas", () => {
    const h = desenhar([{ rotulo: "Categoria", valor: "Mensalista", className: "sm:col-span-2" }, { rotulo: "Horário", valor: "x", largo: true }], {
      colunas: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-4",
    });
    expect(h.startsWith('<dl class="grid text-ui grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-4">')).toBe(true);
    expect(h).not.toContain("xl:grid-cols-3");
    expect(h).toContain('<div class="min-w-0 sm:col-span-2"><dt class="text-helper text-fg-muted">Categoria</dt>');
    expect(h).toContain('<div class="min-w-0 sm:col-span-2 xl:col-span-3"><dt class="text-helper text-fg-muted">Horário</dt>');
  });

  it("no lado, mono e vazio também valem", () => {
    const h = renderToStaticMarkup(
      React.createElement(ParesRotuloValor, { pares: [{ rotulo: "Código", valor: "0042", mono: true }, { rotulo: "Obs.", valor: null }], vazio: "—" }),
    );
    expect(h).toContain('<dd class="min-w-0 break-words text-fg tnum">0042</dd>');
    expect(h).toContain('<dt class="c41-rotulo pt-0.5">Obs.</dt><dd class="min-w-0 break-words text-fg">—</dd>');
  });
});
