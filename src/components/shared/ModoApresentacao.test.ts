import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

import { ModoApresentacao } from "./ModoApresentacao";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A moldura do modo Expandir (03/12/2026, funcionalidade-1016; topo de duas
// linhas e rodapé pelo nome desde 04/12/2026, MEL-1072).
describe("ModoApresentacao", () => {
  const passos = [{ rotulo: "Visão geral" }, { rotulo: "Etapa 1 de 2", nome: "Conferir documentos" }, { rotulo: "Etapa 2 de 2", nome: "Lançar" }];
  const montar = (passo: number) =>
    renderToStaticMarkup(
      React.createElement(
        ModoApresentacao,
        { titulo: "Admissão", tipo: "Fluxo", subtitulo: "DP · versão 2", icone: null, passos, passo, aoMudarDePasso: () => {}, voltarHref: "/apoio/fluxos?fluxo=x" } as unknown as React.ComponentProps<typeof ModoApresentacao>,
        React.createElement("p", null, "conteúdo"),
      ),
    );

  it("ocupa a janela inteira, com o tipo, o título, o passo pelo nome, o Recolher e o progresso", () => {
    const h = montar(1);
    expect(h).toContain("fixed inset-0");
    expect(h).toContain("Fluxo · DP · versão 2");
    expect(h).toContain("Admissão");
    expect(h).toContain("Etapa 1 de 2");
    expect(h).toContain("Conferir documentos");
    expect(h).toContain("Recolher");
    expect(h).not.toContain("Apresentar");
    expect(h).toContain('aria-valuenow="2"');
    expect(h).toContain("conteúdo");
  });

  it("o rodapé diz o mesmo que o topo: o anterior e o próximo pelo nome, sem outra contagem", () => {
    const h = montar(1);
    expect(h).toContain("Anterior: Visão geral (←)");
    expect(h).toContain("Próximo: Etapa 2 de 2 · Lançar (→)");
    expect(h).not.toMatch(/2 de 3/);
  });

  it("um segmento de progresso por passo, acesos até o atual", () => {
    const h = montar(1);
    const segmentos = h.match(/<span class="h-1 [^"]*"/g) ?? [];
    expect(segmentos).toHaveLength(3);
    expect(segmentos.map((s) => s.includes("bg-brand"))).toEqual([true, true, false]);
  });

  it("nas pontas, a seta daquele lado fica desabilitada", () => {
    expect(montar(0)).toMatch(/aria-label="Anterior \(←\)"[^>]*disabled|disabled[^>]*aria-label="Anterior \(←\)"/);
    expect(montar(2)).toMatch(/aria-label="Próximo \(→\)"[^>]*disabled|disabled[^>]*aria-label="Próximo \(→\)"/);
  });
});
