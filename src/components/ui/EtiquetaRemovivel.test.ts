import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EtiquetaRemovivel } from "./EtiquetaRemovivel";
import { SegmentedControl } from "./SegmentedControl";

// O componente com o conteúdo opcional nas props: o texto vai como argumento do createElement.
type Props = Omit<React.ComponentProps<typeof EtiquetaRemovivel>, "children"> & { children?: React.ReactNode };
const Etiqueta = EtiquetaRemovivel as (p: Props) => React.ReactElement;

vi.mock("next/link", () => ({ default: (p: { children: React.ReactNode }) => React.createElement("a", null, p.children) }));
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// Decisões D5 e D7 do Kauan (06/12/2026, MEL-1083).
describe("EtiquetaRemovivel", () => {
  it("ligada: o azul do filtro e o × com nome e alvo de 24 px", () => {
    const html = renderToStaticMarkup(React.createElement(Etiqueta, { rotulo: "Situação", aoTirar: () => {} }, "Pago"));
    expect(html).toContain("bg-brand-subtle");
    expect(html).toContain('aria-label="Tirar o filtro de situação"');
    expect(html).toMatch(/size-5 before:-inset-0\.5/);
  });

  it("sem aoTirar é o padrão à vista: neutra e sem ×", () => {
    const html = renderToStaticMarkup(React.createElement(Etiqueta, { rotulo: "Período" }, "Nov/2026"));
    expect(html).toContain("bg-surface-2");
    expect(html).not.toContain("<button");
  });

  it("a tag tem o × pequeno, também com 24 px de alvo", () => {
    const html = renderToStaticMarkup(
      React.createElement(Etiqueta, { variante: "tag", rotuloDoTirar: "Tirar a tag fiscal", aoTirar: () => {} }, "fiscal")
    );
    expect(html).toContain('aria-label="Tirar a tag fiscal"');
    expect(html).toMatch(/size-4 before:-inset-1/);
  });
});

describe("SegmentedControl — rotulosNumaLinha", () => {
  it("cada opção na largura do rótulo, sem quebrar o texto", () => {
    const html = renderToStaticMarkup(
      React.createElement(SegmentedControl<"A" | "B">, {
        label: "Origem",
        larguraCheia: true,
        rotulosNumaLinha: true,
        active: "A",
        onChange: () => {},
        items: [
          { key: "A", label: "Não informada" },
          { key: "B", label: "Indicação" },
        ],
      })
    );
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("flex-auto");
    expect(html).not.toContain("flex-1 min-w-0");
  });
});
