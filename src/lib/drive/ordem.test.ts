import { describe, expect, it } from "vitest";
import { COLUNAS_DA_PASTA, ORDEM_DE_SEMPRE, lerOrdem, ordemDoValor, ordenarEmMemoria, parametrosDaOrdem, proximaOrdem, resolverOrdem } from "./ordem";

describe("a ordem pela coluna (MEL-1418)", () => {
  it("lê a URL, e o que não é coluna é a ordem de sempre", () => {
    expect(lerOrdem(COLUNAS_DA_PASTA, { ordem: "data" })).toEqual({ por: "data", sentido: "desc" });
    expect(lerOrdem(COLUNAS_DA_PASTA, { ordem: "nome", sentido: "desc" })).toEqual({ por: "nome", sentido: "desc" });
    expect(lerOrdem(COLUNAS_DA_PASTA, { ordem: "senha" })).toBeNull();
    expect(lerOrdem(COLUNAS_DA_PASTA, {})).toBeNull();
  });
  it("o clique na mesma coluna inverte; em outra, começa no sentido dela", () => {
    expect(proximaOrdem(null, "nome")).toEqual({ por: "nome", sentido: "asc" });
    expect(proximaOrdem({ por: "nome", sentido: "asc" }, "nome")).toEqual({ por: "nome", sentido: "desc" });
    expect(proximaOrdem({ por: "nome", sentido: "asc" }, "tamanho")).toEqual({ por: "tamanho", sentido: "desc" });
  });
  it("a ordem de sempre não escreve nada na URL", () => {
    expect(parametrosDaOrdem(null)).toEqual({});
    expect(parametrosDaOrdem({ por: "tipo", sentido: "asc" })).toEqual({ ordem: "tipo", sentido: "asc" });
  });
});

// A ordem lembrada por pessoa (18/12/2026, MEL-1476, C1).
describe("a ordem lembrada", () => {
  it("a guardada só vale se ainda é coluna da lista", () => {
    expect(ordemDoValor(COLUNAS_DA_PASTA, { por: "data", sentido: "desc" })).toEqual({ por: "data", sentido: "desc" });
    expect(ordemDoValor(COLUNAS_DA_PASTA, { por: "senha", sentido: "asc" })).toBeNull();
    expect(ordemDoValor(COLUNAS_DA_PASTA, { por: "nome", sentido: "para cima" })).toBeNull();
    expect(ordemDoValor(COLUNAS_DA_PASTA, "nome")).toBeNull();
    expect(ordemDoValor(COLUNAS_DA_PASTA, null)).toBeNull();
  });
  it("a URL ganha e passa a ser a guardada; sem nada na URL, vale a guardada", () => {
    const guardada = { por: "tamanho", sentido: "desc" };
    expect(resolverOrdem(COLUNAS_DA_PASTA, {}, guardada)).toEqual({ ordem: guardada });
    expect(resolverOrdem(COLUNAS_DA_PASTA, { ordem: "nome" }, guardada)).toEqual({ ordem: { por: "nome", sentido: "asc" }, gravar: { valor: { por: "nome", sentido: "asc" } } });
    // A mesma da guardada não grava de novo.
    expect(resolverOrdem(COLUNAS_DA_PASTA, { ordem: "tamanho", sentido: "desc" }, guardada)).toEqual({ ordem: guardada });
    expect(resolverOrdem(COLUNAS_DA_PASTA, {}, null)).toEqual({ ordem: null });
  });
  it("\"padrao\" volta à de sempre e apaga a guardada", () => {
    expect(resolverOrdem(COLUNAS_DA_PASTA, { ordem: ORDEM_DE_SEMPRE }, { por: "data", sentido: "asc" })).toEqual({ ordem: null, gravar: { valor: null } });
    expect(resolverOrdem(COLUNAS_DA_PASTA, { ordem: ORDEM_DE_SEMPRE }, null)).toEqual({ ordem: null });
  });
  it("o primeiro clique em \"Enviado por\" é de A a Z", () => {
    expect(proximaOrdem(null, "enviadoPor")).toEqual({ por: "enviadoPor", sentido: "asc" });
  });
});

describe("ordenarEmMemoria (o resultado da procura)", () => {
  const itens = [
    { nome: "b.pdf", tamanho: 10, empresa: "Zeta" },
    { nome: "a.pdf", tamanho: 30, empresa: null },
    { nome: "c.pdf", tamanho: 20, empresa: "Alfa" },
  ];
  const valor = (i: (typeof itens)[number], c: string) => (c === "tamanho" ? i.tamanho : c === "empresa" ? i.empresa : i.nome);
  it("ordena pela coluna, nos dois sentidos, com o vazio sempre no fim", () => {
    expect(ordenarEmMemoria(itens, { por: "tamanho", sentido: "desc" }, valor, (i) => i.nome).map((i) => i.nome)).toEqual(["a.pdf", "c.pdf", "b.pdf"]);
    expect(ordenarEmMemoria(itens, { por: "empresa", sentido: "asc" }, valor, (i) => i.nome).map((i) => i.nome)).toEqual(["c.pdf", "b.pdf", "a.pdf"]);
    expect(ordenarEmMemoria(itens, { por: "empresa", sentido: "desc" }, valor, (i) => i.nome).map((i) => i.nome)).toEqual(["b.pdf", "c.pdf", "a.pdf"]);
  });
  it("sem ordem, fica como veio", () => {
    expect(ordenarEmMemoria(itens, null, valor, (i) => i.nome)).toEqual(itens);
  });
});
