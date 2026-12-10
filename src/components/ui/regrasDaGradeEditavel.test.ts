import { describe, expect, it } from "vitest";
import { colagemDeVarias, colarNaGrade, gradeParaTexto, lerDaColagem, textoParaGrade } from "./regrasDaGradeEditavel";

describe("grade editável do DP (MEL-1280, X15)", () => {
  it("lê o que veio do Excel: linhas, tabulação e a quebra do fim", () => {
    expect(lerDaColagem("1.621,00\t7,5\r\n2.902,84\t9\r\n", 2)).toEqual([
      ["1.621,00", "7,5"],
      ["2.902,84", "9"],
    ]);
  });

  it("completa as colunas que faltam e corta as que sobram", () => {
    expect(lerDaColagem("A\nB\tx\ty", 2)).toEqual([
      ["A", ""],
      ["B", "x"],
    ]);
  });

  it("sabe quando a colagem é de mais de uma célula", () => {
    expect(colagemDeVarias("7,5")).toBe(false);
    expect(colagemDeVarias("7,5\n")).toBe(false);
    expect(colagemDeVarias("1\t2")).toBe(true);
    expect(colagemDeVarias("1\n2")).toBe(true);
  });

  it("cola a partir da célula e cresce a grade", () => {
    const grade = [["a", "b"]];
    expect(colarNaGrade(grade, 0, 1, [["x"], ["y"]], 2)).toEqual([
      ["a", "x"],
      ["", "y"],
    ]);
    expect(grade).toEqual([["a", "b"]]);
  });

  it("vai e volta do texto das ações (uma faixa por linha, ;)", () => {
    const grade = [
      ["1.621,00", "7,5"],
      ["", ""],
      ["", "14"],
    ];
    const texto = gradeParaTexto(grade);
    expect(texto).toBe("1.621,00; 7,5\n; 14");
    expect(textoParaGrade(texto, 2)).toEqual([
      ["1.621,00", "7,5"],
      ["", "14"],
    ]);
  });
});
