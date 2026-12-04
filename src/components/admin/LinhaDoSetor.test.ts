import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LinhaDoSetor } from "./LinhaDoSetor";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

type Props = React.ComponentProps<typeof LinhaDoSetor>;
const html = (p: Partial<Props> = {}) =>
  renderToStaticMarkup(
    React.createElement(LinhaDoSetor, { href: "/admin/setores?setor=bpo", nome: "BPO", cor: "#123456", ativo: true, atual: false, modulosLigados: 14, pessoas: 1, ...p }),
  );

// Os números de cada setor em pílulas com ícone (04/12/2026, MEL-1036).
describe("LinhaDoSetor", () => {
  it("dois selos com ícone, o número à vista e a frase na dica e no leitor de tela", () => {
    const h = html();
    expect(h).toContain('data-dica="14 módulos ligados"');
    expect(h).toContain('data-dica="1 pessoa"');
    expect(h).toContain('<span class="sr-only">14 módulos ligados</span>');
    expect(h).toContain('<span class="sr-only">1 pessoa</span>');
    expect(h).toContain('<span aria-hidden="true">14</span>');
    expect(h).toContain("lucide-layout-grid");
    expect(h).toContain("lucide-users");
    expect(h).not.toContain(" · ");
  });

  it("o setor aberto fica marcado; o inativo, apagado e com a bolinha", () => {
    expect(html({ atual: true })).toContain('aria-current="page"');
    const inativo = html({ ativo: false });
    expect(inativo).toContain("text-fg-muted");
    expect(inativo).toContain("Inativo");
  });
});
