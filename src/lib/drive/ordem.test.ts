import { describe, expect, it } from "vitest";
import { COLUNAS_DA_PASTA, lerOrdem, parametrosDaOrdem, proximaOrdem } from "./ordem";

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
