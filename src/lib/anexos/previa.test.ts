import { describe, expect, it } from "vitest";
import { afastar, aproximar, limitarZoom, paragrafosDoDocx, rotuloDoZoom, serveInline, textoDaCelula, tipoDaPrevia, zoomParaCaber, ZOOM_MAXIMO, ZOOM_MINIMO } from "./previa";

describe("pré-visualização de anexo", () => {
  it("o tipo gravado decide o que se mostra", () => {
    expect(tipoDaPrevia("image/jpeg", "foto.jpg")).toBe("imagem");
    expect(tipoDaPrevia("image/png", "x")).toBe("imagem");
    expect(tipoDaPrevia("application/pdf", "foto.jpg")).toBe("pdf");
    expect(tipoDaPrevia("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "a.docx")).toBe("documento");
    expect(tipoDaPrevia("application/zip", "planilha.xlsx")).toBe("planilha");
    expect(tipoDaPrevia("text/csv", "a.csv")).toBe("documento");
    expect(tipoDaPrevia("video/mp4", "a.mp4")).toBe("nenhuma");
    expect(tipoDaPrevia("application/zip", "pacote.zip")).toBe("nenhuma");
  });

  it("só imagem e PDF são servidos abertos no navegador", () => {
    expect(serveInline("imagem")).toBe(true);
    expect(serveInline("pdf")).toBe(true);
    expect(serveInline("documento")).toBe(false);
    expect(serveInline("nenhuma")).toBe(false);
  });

  it("o zoom anda em passos e fica nos limites", () => {
    expect(aproximar(1)).toBe(1.25);
    expect(afastar(1)).toBe(0.8);
    expect(aproximar(ZOOM_MAXIMO)).toBe(ZOOM_MAXIMO);
    expect(afastar(ZOOM_MINIMO)).toBe(ZOOM_MINIMO);
    expect(limitarZoom(Number.NaN)).toBe(1);
    expect(rotuloDoZoom(1.25)).toBe("125%");
  });

  it("ajustar à tela reduz a grande e não amplia a pequena", () => {
    expect(zoomParaCaber({ largura: 4000, altura: 2000 }, { largura: 1000, altura: 800 })).toBe(0.25);
    expect(zoomParaCaber({ largura: 2000, altura: 1000 }, { largura: 1000, altura: 800 })).toBe(0.5);
    expect(zoomParaCaber({ largura: 300, altura: 200 }, { largura: 1000, altura: 800 })).toBe(1);
    expect(zoomParaCaber({ largura: 0, altura: 0 }, { largura: 1000, altura: 800 })).toBe(1);
  });

  it("o Word vira parágrafos de texto, com tabulação, quebra e entidades", () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>Olá</w:t></w:r><w:r><w:t xml:space="preserve"> mundo &amp; cia</w:t></w:r></w:p>' +
      "<w:p></w:p><w:p></w:p><w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t><w:br/><w:t>C</w:t></w:r></w:p><w:p></w:p></w:body></w:document>";
    expect(paragrafosDoDocx(xml)).toEqual(["Olá mundo & cia", "", "A\tB\nC"]);
    expect(paragrafosDoDocx("<w:document/>")).toEqual([]);
  });

  it("a célula vira texto curto, de qualquer jeito que o Excel guardou", () => {
    expect(textoDaCelula(null)).toBe("");
    expect(textoDaCelula(12.5)).toBe("12.5");
    expect(textoDaCelula(new Date("2026-12-02T00:00:00Z"))).toBe("02/12/2026");
    expect(textoDaCelula({ formula: "A1+1", result: 3 })).toBe("3");
    expect(textoDaCelula({ richText: [{ text: "a" }, { text: "b" }] })).toBe("ab");
    expect(textoDaCelula({ text: "link", hyperlink: "x" })).toBe("link");
    expect(textoDaCelula("x".repeat(600))).toHaveLength(500);
  });
});
