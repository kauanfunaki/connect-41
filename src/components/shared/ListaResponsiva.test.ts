import * as React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CabecalhoDeAcoes,
  Cartao,
  COLUNA_PELO_CONTEUDO,
  CORTE_EM_DUAS_LINHAS,
  CORTE_NUMA_LINHA,
  InfoDoCartao,
  TabelaNoDesktop,
  TabelaPadrao,
  TextoDaCelula,
  TopoDoCartao,
} from "./ListaResponsiva";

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

// A barreira do valor longo (09/12/2026, BUG-1286): um valor sem espaço não
// estica a coluna nem cria rolagem lateral.
describe("valor longo na tabela", () => {
  const SEM_ESPACO = "x".repeat(100);
  const el = React.createElement;

  /** As classes do elemento que tem o texto, na marcação. */
  function classesDe(html: string, texto: string): string[] {
    const m = new RegExp(`class="([^"]*)"[^>]*>${texto}<`).exec(html);
    return m ? m[1].split(/\s+/) : [];
  }

  it("uma linha com 100 caracteres sem espaço sai cortada: o nome em duas linhas, o valor técnico numa, a data sem quebrar", () => {
    const linha = el(
      "tr",
      null,
      el("td", null, el(TextoDaCelula, { linhas: 2, children: `nome${SEM_ESPACO}` })),
      el("td", null, el(TextoDaCelula, null, `senha${SEM_ESPACO}`)),
      el("td", { className: COLUNA_PELO_CONTEUDO }, "09/12/2026"),
    );
    const h = renderToStaticMarkup(el(TabelaPadrao, null, el("table", null, el("tbody", null, linha))));

    const nome = classesDe(h, `nome${SEM_ESPACO}`);
    expect(nome).toEqual(expect.arrayContaining(["c41-duas-linhas", "line-clamp-2", "wrap-anywhere", "max-w-64"]));
    expect(nome).not.toContain("truncate");

    const senha = classesDe(h, `senha${SEM_ESPACO}`);
    expect(senha).toEqual(expect.arrayContaining(["block", "truncate", "c41-cortavel", "max-w-64"]));

    expect(classesDe(h, "09/12/2026")).toEqual(expect.arrayContaining(["w-px", "whitespace-nowrap"]));
  });

  it("as constantes do corte são as que o TextoDaCelula usa, e a largura troca o teto", () => {
    expect(renderToStaticMarkup(el(TextoDaCelula, null, "a"))).toContain(CORTE_NUMA_LINHA);
    expect(renderToStaticMarkup(el(TextoDaCelula, { linhas: 2, children: "a" }))).toContain(CORTE_EM_DUAS_LINHAS);
    const estreito = renderToStaticMarkup(el(TextoDaCelula, { largura: "max-w-40", children: "a" }));
    expect(estreito).toContain("max-w-40");
    expect(estreito).not.toContain("max-w-64");
  });

  it("no cartão do celular, o valor sem espaço quebra dentro da largura", () => {
    const h = renderToStaticMarkup(
      el(Cartao, null, el(TopoDoCartao, { nome: SEM_ESPACO, valor: "R$ 10,00" }), el(InfoDoCartao, null, `info${SEM_ESPACO}`)),
    );
    expect(h).toMatch(/^<div class="[^"]*\bmin-w-0 wrap-anywhere\b/);
    expect(classesDe(h, SEM_ESPACO)).toEqual(expect.arrayContaining(["min-w-0", "wrap-anywhere"]));
    expect(classesDe(h, `info${SEM_ESPACO}`)).toContain("wrap-anywhere");
    // O valor à direita segue numa linha.
    expect(classesDe(h, "R\\$ 10,00")).toContain("whitespace-nowrap");
  });

  it("o casco parte a palavra longa em toda célula e dá teto ao corte numa linha", () => {
    const css = readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8").replace(/\r\n/g, "\n");
    expect(css).toMatch(/\.c41-tabela > table > tbody > tr > td \{\n\s*overflow-wrap: anywhere;/);
    expect(css).toMatch(/@layer components \{\n\s*\.c41-tabela > table:not\(\.table-fixed\) > tbody > tr > td \.truncate \{\n\s*max-width: 20rem;/);
    expect(css).toContain(".c41-tabela > table > tbody > tr > td > :is(.block, .c41-duas-linhas)");
  });
});
