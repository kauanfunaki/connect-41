import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IconeDoArquivo, extensaoDoArquivo, tipoDoArquivo } from "./IconeDoArquivo";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const desenhar = (p: React.ComponentProps<typeof IconeDoArquivo>) => renderToStaticMarkup(React.createElement(IconeDoArquivo, p));

// 18/12/2026, MEL-1473 (lote 3): as quatro cópias viraram esta.
describe("tipoDoArquivo", () => {
  it("pela extensão do nome, sem diferença de maiúsculas", () => {
    expect(tipoDoArquivo({ nome: "Contrato.PDF" })).toBe("pdf");
    expect(tipoDoArquivo({ nome: "balancete.xlsx" })).toBe("planilha");
    expect(tipoDoArquivo({ nome: "extrato.csv" })).toBe("planilha");
    expect(tipoDoArquivo({ nome: "carta.docx" })).toBe("texto");
    expect(tipoDoArquivo({ nome: "retorno.ofx" })).toBe("texto");
    expect(tipoDoArquivo({ nome: "foto.jpeg" })).toBe("imagem");
    expect(tipoDoArquivo({ nome: "notas.zip" })).toBe("compactado");
    expect(tipoDoArquivo({ nome: "nfe.xml" })).toBe("codigo");
    expect(tipoDoArquivo({ nome: "gravacao.mp4" })).toBe("video");
    expect(tipoDoArquivo({ nome: "sem-extensao" })).toBe("outro");
    expect(tipoDoArquivo({ nome: "desconhecido.abc" })).toBe("outro");
  });

  it("pelo formato já classificado (Honorários: pdf, word, imagem)", () => {
    expect(tipoDoArquivo({ formato: "pdf" })).toBe("pdf");
    expect(tipoDoArquivo({ formato: "word" })).toBe("texto");
    expect(tipoDoArquivo({ formato: "imagem" })).toBe("imagem");
    expect(tipoDoArquivo({ formato: ".TIFF" })).toBe("imagem");
    expect(tipoDoArquivo({ formato: "outro" })).toBe("outro");
  });

  it("o mime decide quando o nome não diz", () => {
    expect(tipoDoArquivo({ nome: "anexo", mime: "application/pdf" })).toBe("pdf");
    expect(tipoDoArquivo({ nome: "anexo", mime: "image/png" })).toBe("imagem");
    expect(tipoDoArquivo({ mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })).toBe("planilha");
    expect(tipoDoArquivo({ mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })).toBe("texto");
    expect(tipoDoArquivo({ mime: "application/zip" })).toBe("compactado");
    expect(tipoDoArquivo({ mime: "video/webm" })).toBe("video");
    expect(tipoDoArquivo({ mime: "application/octet-stream" })).toBe("outro");
    // O nome conhecido vence o mime.
    expect(tipoDoArquivo({ nome: "nota.xml", mime: "text/plain" })).toBe("codigo");
  });

  it("extensaoDoArquivo: maiúsculas, até 4 letras, vazia sem ponto", () => {
    expect(extensaoDoArquivo("a.pdf")).toBe("PDF");
    expect(extensaoDoArquivo("a.jpeg")).toBe("JPEG");
    expect(extensaoDoArquivo("a.download")).toBe("DOWN");
    expect(extensaoDoArquivo("sem")).toBe("");
  });
});

describe("IconeDoArquivo", () => {
  it("ícone na cor do tipo, decorativo, 18px por padrão", () => {
    const pdf = desenhar({ nome: "a.pdf" });
    expect(pdf).toContain('aria-hidden="true"');
    expect(pdf).toContain('data-tipo="pdf"');
    expect(pdf).toContain("text-danger");
    expect(pdf).toContain('width="18"');
    expect(desenhar({ nome: "a.xlsx" })).toContain("text-success");
    expect(desenhar({ nome: "a.png" })).toContain("text-brand");
    expect(desenhar({ nome: "a.xml" })).toContain("text-warning");
    expect(desenhar({ nome: "a.docx" })).toContain("text-fg-secondary");
    expect(desenhar({ nome: "a.zip" })).toContain("text-fg-muted");
    expect(desenhar({ nome: "a" })).toContain("text-fg-muted");
  });

  it("size e className a mais (o mt-0.5 dos Honorários)", () => {
    const h = desenhar({ formato: "word", size: 14, className: "mt-0.5" });
    expect(h).toContain('width="14"');
    expect(h).toContain("shrink-0 text-fg-secondary mt-0.5");
  });

  it("etiqueta: a extensão escrita no quadradinho, com o tom do tipo", () => {
    const pdf = desenhar({ nome: "curriculo.pdf", aparencia: "etiqueta" });
    expect(pdf).toMatch(/^<span aria-hidden="true" data-tipo="pdf" class="[^"]*bg-danger\/10 text-danger-fg border-danger\/20[^"]*">PDF<\/span>$/);
    expect(pdf).toContain("text-micro");
    expect(desenhar({ nome: "foto.jpg", aparencia: "etiqueta" })).toContain("bg-brand-subtle text-brand");
    expect(desenhar({ nome: "sem-extensao", aparencia: "etiqueta" })).toContain(">ARQ</span>");
  });
});
