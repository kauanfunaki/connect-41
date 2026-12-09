import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { soWinAnsi, textoDoPdf } from "./tabelaPdf";

// MEL-1270 (CodeQL): os PDFs do DP tinham a faixa [^\x20-\x7E -ÿ] com um espaço
// comum no lugar do 0xA0, e os controles 0x7F–0x9F passavam para a Helvetica.
describe("soWinAnsi", () => {
  it("mantém o português, o Latin-1 visível e troca aspas e travessões curvos", () => {
    expect(soWinAnsi("Ação nº 1 — “Férias” ‘ok’ – 50% × ½ ° ª")).toBe("Ação nº 1 - \"Férias\" 'ok' - 50% × ½ ° ª");
    expect(soWinAnsi("a b")).toBe("a b");
  });

  it("tira os controles 0x7F–0x9F, que a Helvetica não desenha", () => {
    expect(soWinAnsi("a\u007fb\u0080c\u0085d\u009fe")).toBe("abcde");
  });

  it("tira o que fica fora do WinAnsi deste corte (emoji, setas)", () => {
    expect(soWinAnsi("ok ✓ → 🙂 fim")).toBe("ok    fim");
  });

  it("o texto limpo cabe na Helvetica padrão", async () => {
    const pdf = await PDFDocument.create();
    const fonte = await pdf.embedFont(StandardFonts.Helvetica);
    expect(() => fonte.widthOfTextAtSize(soWinAnsi("Recibo\u0085 de “férias” — R$ 1.234,56"), 10)).not.toThrow();
  });
});

describe("textoDoPdf", () => {
  it("segue o soWinAnsi e troca o ponto do meio por hífen", () => {
    expect(textoDoPdf("Folha · Março\u0090")).toBe("Folha - Março");
  });
});
