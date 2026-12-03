import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { categoriaSchema } from "@/lib/chamados/regras";
import { ResolverOChamado } from "./ResolverOChamado";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const raiz = { ...categoriaSchema.parse({ name: "Infraestrutura" }), id: "raiz" };
const categoria = { ...categoriaSchema.parse({ name: "Hardware", parentId: "raiz" }), id: "cat-1" };
const html = (extra: Partial<React.ComponentProps<typeof ResolverOChamado>> = {}) => renderToStaticMarkup(React.createElement(ResolverOChamado, {
  categoriaAtual: "cat-1", categorias: [raiz, categoria], responsaveis: [], euFicoResponsavel: false, salvando: false, erro: "", onResolver: () => {}, onFechar: () => {}, ...extra,
}));

describe("ResolverOChamado — os responsáveis antes de confirmar (MEL-1006)", () => {
  it("com responsável atribuído, mostra quem é", () => {
    expect(html({ responsaveis: ["Ana"] })).toContain("Responsável:</span> Ana");
    expect(html({ responsaveis: ["Ana", "Bia"] })).toContain("Responsáveis:</span> Ana, Bia");
    expect(html({ responsaveis: ["Ana"] })).not.toContain("Você fica como responsável");
  });
  it("sem ninguém, avisa que quem resolve fica como responsável", () => {
    expect(html({ euFicoResponsavel: true })).toContain("Você fica como responsável.");
  });
  it("sem ninguém e sem poder ser responsável, não promete nada", () => {
    expect(html()).not.toContain("Responsável");
  });
});
