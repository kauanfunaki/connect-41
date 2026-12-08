import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// As pílulas de data da barra (07/12/2026, Notion 07/12 ponto 37, MEL-1214):
// Período (por dia) e Competência (por mês), com o mesmo desenho. O painel só
// existe aberto; aqui se confere o gatilho, que diz o que está escolhido.

let busca = new URLSearchParams();
vi.mock("next/navigation", () => ({
  usePathname: () => "/sped-fiscal/motor/documentos",
  useSearchParams: () => busca,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

beforeAll(() => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function desenhar(qual: "PilulaDePeriodo" | "PilulaDeCompetencia", props: Record<string, unknown>, url = "") {
  busca = new URLSearchParams(url);
  const mod = await import("./PilulasDeData");
  return renderToStaticMarkup(React.createElement(mod[qual] as React.FC<Record<string, unknown>>, props));
}

describe("PilulaDeCompetencia", () => {
  it("um mês só: o rótulo e o mês por extenso, ou o atalho quando é um", async () => {
    expect(await desenhar("PilulaDeCompetencia", { intervalo: false, de: "2026-09" })).toContain('aria-label="Competência: set 2026"');
    expect(await desenhar("PilulaDeCompetencia", { intervalo: false, de: "2026-11" })).toContain('aria-label="Competência: Mês passado"');
  });

  it("intervalo: os meses do primeiro ao último, e o atalho dos seis meses", async () => {
    expect(await desenhar("PilulaDeCompetencia", { de: "2026-03", ate: "2026-05", nomeDe: "de", nomeAte: "ate" })).toContain('aria-label="Competência: mar a mai 2026"');
    expect(await desenhar("PilulaDeCompetencia", { de: "2026-07", ate: "2026-12", nomeDe: "de", nomeAte: "ate" })).toContain('aria-label="Competência: Últimos 6 meses"');
  });

  it("acesa quando a competência está na URL; apagada sem ela", async () => {
    expect(await desenhar("PilulaDeCompetencia", { intervalo: false, de: "2026-09" }, "competencia=2026-09")).toContain("bg-brand-subtle");
    expect(await desenhar("PilulaDeCompetencia", { intervalo: false, de: "2026-09" })).not.toContain("bg-brand-subtle");
  });

  it("o ano inteiro, no SPED anual", async () => {
    expect(await desenhar("PilulaDeCompetencia", { intervalo: false, de: "2026", aceitaAno: true })).toContain('aria-label="Competência: ano de 2026"');
  });
});

describe("PilulaDePeriodo", () => {
  it("o atalho quando as datas são as dele, senão o período por extenso", async () => {
    expect(await desenhar("PilulaDePeriodo", { de: "2026-12-01", ate: "2026-12-31" })).toContain('aria-label="Período: Este mês"');
    expect(await desenhar("PilulaDePeriodo", { rotulo: "Rota", de: "2026-10-03", ate: "2026-10-09" })).toContain('aria-label="Rota: 03 – 09 out 2026"');
  });
});
