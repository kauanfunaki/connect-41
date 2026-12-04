import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaNoDesktop, TabelaPadrao, TextoDaCelula } from "./ListaResponsiva";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A tabela padrão que não some no celular (02/12/2026, melhoria-993).
describe("TabelaPadrao", () => {
  it("tem o casco do Connect e rola de lado, sem esconder no celular", () => {
    const h = renderToStaticMarkup(React.createElement(TabelaPadrao, null, React.createElement("table")));
    expect(h).toContain("c41-tabela");
    expect(h).toContain("overflow-x-auto");
    expect(h).not.toContain("hidden");
  });

  it("o TabelaNoDesktop continua escondido no celular", () => {
    const h = renderToStaticMarkup(React.createElement(TabelaNoDesktop, { padrao: true } as React.ComponentProps<typeof TabelaNoDesktop>, React.createElement("table")));
    expect(h).toContain("hidden md:block");
  });
});

// Tabelas: texto longo numa linha com a dica e coluna de ações sem rótulo à vista (04/12/2026, MEL-1067).
describe("peças da tabela", () => {
  it("o texto longo corta numa linha, em bloco (centraliza no casco) e com teto de largura", () => {
    const h = renderToStaticMarkup(React.createElement(TextoDaCelula, null, "Um título comprido que não cabe"));
    expect(h).toContain("truncate");
    expect(h).toContain("block");
    expect(h).toContain("max-w-64");
  });

  it("o cabeçalho de ações diz \"Ações\" só ao leitor de tela, com a largura do conteúdo", () => {
    const linha = React.createElement("tr", null, React.createElement(CabecalhoDeAcoes));
    const h = renderToStaticMarkup(React.createElement("table", null, React.createElement("thead", null, linha)));
    expect(h).toContain('<span class="sr-only">Ações</span>');
    expect(h).toContain(COLUNA_PELO_CONTEUDO);
  });
});
