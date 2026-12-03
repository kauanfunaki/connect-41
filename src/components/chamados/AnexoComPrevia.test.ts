import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AnexoComPrevia } from "./AnexoComPrevia";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const html = (anexo: Partial<React.ComponentProps<typeof AnexoComPrevia>["anexo"]> = {}) => renderToStaticMarkup(React.createElement(AnexoComPrevia, {
  anexo: { id: "a1", fileName: "tela-do-erro.png", mimeType: "image/png", internal: false, ...anexo },
  icone: React.createElement("svg", { "data-icone": "tipo" }), tamanho: "120 KB",
  enviadoPor: "Ana", enviadoEm: { texto: "03/12/2026 14:30", iso: "2026-12-03T17:30:00.000Z" },
}));

describe("AnexoComPrevia — o anexo em cartão (MEL-1012)", () => {
  it("a imagem aparece em miniatura pela rota de ver, sem clicar", () => {
    const h = html();
    expect(h).toContain('src="/api/chamados/anexos/a1/ver"');
    expect(h).toContain('loading="lazy"');
    expect(h).not.toContain('data-icone="tipo"');
  });
  it("PDF e planilha aparecem com o ícone do tipo, sem miniatura", () => {
    for (const [fileName, mimeType] of [["nota.pdf", "application/pdf"], ["lancamentos.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]]) {
      const h = html({ fileName, mimeType });
      expect(h).toContain('data-icone="tipo"');
      expect(h).not.toContain("<img");
    }
  });
  it("mostra o nome, quem enviou e a data; o cartão abre a prévia e o ícone baixa", () => {
    const h = html();
    expect(h).toContain("tela-do-erro.png");
    expect(h).toContain("Ana · ");
    expect(h).toContain('<time dateTime="2026-12-03T17:30:00.000Z">03/12/2026 14:30</time>');
    expect(h).toContain('aria-label="Ver tela-do-erro.png"');
    expect(h).toMatch(/<a href="\/api\/chamados\/anexos\/a1" download=""/);
  });
  it("o anexo interno vem marcado como só da equipe", () => {
    expect(html({ internal: true })).toContain("somente a equipe vê");
    expect(html()).not.toContain("somente a equipe vê");
  });
});
