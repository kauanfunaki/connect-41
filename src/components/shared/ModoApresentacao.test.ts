import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

import { ModoApresentacao } from "./ModoApresentacao";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A moldura do Modo Apresentação (03/12/2026, funcionalidade-1016).
describe("ModoApresentacao", () => {
  const montar = (passo: number) =>
    renderToStaticMarkup(
      React.createElement(
        ModoApresentacao,
        { titulo: "Admissão", subtitulo: "DP · versão 2", rotulos: ["Visão geral", "Etapa 1 de 2", "Etapa 2 de 2"], passo, aoMudarDePasso: () => {}, voltarHref: "/apoio/fluxos?fluxo=x", nomeDoPasso: "etapa" } as unknown as React.ComponentProps<typeof ModoApresentacao>,
        React.createElement("p", null, "conteúdo"),
      ),
    );

  it("ocupa a janela inteira, com o nome, o passo, o sair, o progresso e o X de N", () => {
    const h = montar(1);
    expect(h).toContain("fixed inset-0");
    expect(h).toContain("Admissão");
    expect(h).toContain("DP · versão 2");
    expect(h).toContain("Etapa 1 de 2");
    expect(h).toContain("Esc · sair");
    expect(h).toContain('aria-valuenow="2"');
    expect(h).toContain("2 de 3");
    expect(h).toContain("conteúdo");
  });

  it("nas pontas, a seta daquele lado fica desabilitada", () => {
    expect(montar(0)).toMatch(/aria-label="Etapa anterior \(←\)"[^>]*disabled|disabled[^>]*aria-label="Etapa anterior \(←\)"/);
    expect(montar(2)).toMatch(/aria-label="Próxima etapa \(→\)"[^>]*disabled|disabled[^>]*aria-label="Próxima etapa \(→\)"/);
  });
});
