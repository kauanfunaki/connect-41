import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// Observação do Kauan no item das Certidões (09/11/2026): no "Gasto no mês",
// o "mínimo de R$ 100,00 no mês" saía cortado no fim do detalhe.
describe("MetricCard — o detalhe não corta numa linha só", () => {
  it("quebra em até duas linhas, sem o corte com reticências", async () => {
    const { MetricCard } = await import("./MetricCard");
    const detalhe = "18 consultas · teto de R$ 300,00 · mínimo de R$ 100,00 no mês";
    const html = renderToStaticMarkup(React.createElement(MetricCard, { label: "Gasto no mês", value: "R$ 4,86", detalhe }));
    const p = [...html.matchAll(/<p class="([^"]*)">([^<]*)<\/p>/g)].find((m) => m[2] === detalhe);
    expect(p).toBeDefined();
    const classes = p![1]!.split(" ");
    expect(classes).toContain("line-clamp-2");
    expect(classes).not.toContain("truncate");
  });
});

// Decisão D2 do Kauan (06/12/2026, MEL-1083): o rótulo não corta numa linha só.
describe("MetricCard — o rótulo quebra em até duas linhas", () => {
  it("sem o corte com reticências em nenhuma largura", async () => {
    const { MetricCard } = await import("./MetricCard");
    const label = "Tarefas atrasadas e de hoje";
    const html = renderToStaticMarkup(React.createElement(MetricCard, { label, value: 3 }));
    const p = [...html.matchAll(/<p class="([^"]*)">([^<]*)<\/p>/g)].find((m) => m[2] === label);
    expect(p).toBeDefined();
    const classes = p![1]!.split(" ");
    expect(classes).toContain("line-clamp-2");
    expect(classes).not.toContain("truncate");
  });
});

// Ícones tingidos (Notion 07/12, MEL-1202): o quadradinho na cor do que o
// cartão conta, separado do tom do número.
describe("MetricCard — o ícone tingido", () => {
  const seloDoIcone = (html: string) => /<span class="([^"]*w-7 h-7[^"]*)">/.exec(html)?.[1]?.split(" ") ?? [];

  it("é um quadradinho, não um círculo", async () => {
    const { MetricCard } = await import("./MetricCard");
    const html = renderToStaticMarkup(React.createElement(MetricCard, { label: "Empresas", value: 3, icon: React.createElement("svg") }));
    expect(seloDoIcone(html)).toContain("rounded-md");
    expect(seloDoIcone(html)).not.toContain("rounded-lg");
  });

  it("com `corDoIcone`, o quadradinho tem a cor dela e o número segue o tom", async () => {
    const { MetricCard } = await import("./MetricCard");
    const html = renderToStaticMarkup(
      React.createElement(MetricCard, { label: "Empresas", value: 3, icon: React.createElement("svg"), corDoIcone: "ok", tom: "critico" }),
    );
    expect(seloDoIcone(html)).toContain("text-success-fg");
    expect(html).toMatch(/<p class="[^"]*text-danger-fg[^"]*">3<\/p>/);
  });
});
