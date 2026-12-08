import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Os filtros do Contábil Core (08/12/2026, MEL-1214): a competência e o período
// saíram do painel do Filtros e viraram as pílulas de data ao lado dele. O
// painel só existe aberto; aqui se confere a barra.

let busca = new URLSearchParams();
vi.mock("next/navigation", () => ({
  usePathname: () => "/contabil-core",
  useSearchParams: () => busca,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

beforeAll(() => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T15:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function desenhar(props: Record<string, unknown>, url = "") {
  busca = new URLSearchParams(url);
  const { Filtros } = await import("./Filtros");
  return renderToStaticMarkup(React.createElement(Filtros as React.FC<Record<string, unknown>>, { empresaId: "e1", aba: "extrato", ...props }));
}

describe("Filtros do Contábil Core", () => {
  it("Extrato sem mês: a pílula de Competência diz Todas, e o Período, Qualquer data", async () => {
    const html = await desenhar({ mes: null, recorte: { dc: null, de: null, ate: null, valorMin: null, valorMax: null }, busca: null });
    expect(html).toContain('aria-label="Competência: Todas"');
    expect(html).toContain('aria-label="Período: Qualquer data"');
    // A data não vira etiqueta: a pílula já diz o que está escolhido.
    expect(html).not.toContain("Tirar o filtro de competência");
  });

  it("o mês e o período da URL vão nas pílulas e nos campos ocultos (a busca leva junto)", async () => {
    const html = await desenhar(
      { mes: "2026-10", recorte: { dc: null, de: "2026-10-05", ate: "2026-10-20", valorMin: null, valorMax: null }, busca: null },
      "mes=2026-10&de=2026-10-05&ate=2026-10-20",
    );
    expect(html).toContain('aria-label="Competência: out 2026"');
    expect(html).toContain('aria-label="Período: 05 – 20 out 2026"');
    expect(html).toContain('name="mes" value="2026-10"');
    expect(html).toContain('name="de" value="2026-10-05"');
  });

  it("Painel: só a pílula (sem o botão Filtros), apagada no mês que a tela abre", async () => {
    const html = await desenhar({ aba: "painel", mes: "2026-12", mesPadrao: "2026-12" });
    expect(html).toContain('aria-label="Competência: Este mês"');
    expect(html).not.toContain("bg-brand-subtle");
    expect(html).not.toContain(">Filtros<");
  });
});
