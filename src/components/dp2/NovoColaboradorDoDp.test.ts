import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// BUG-1401: "Novo colaborador" levava a "não encontrada" quem não cadastra pessoa.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { NovoColaboradorDoDp } = await import("./NovoColaboradorDoDp");
const html = (href: string | null, semContrato: { id: string; nome: string }[]) =>
  renderToStaticMarkup(React.createElement(NovoColaboradorDoDp, { hrefDaPessoaNova: href, semContrato, hrefDoContrato: "/dp/colaboradores" }));

describe("o botão Novo colaborador", () => {
  it("some para quem não cadastra pessoa, se não há contrato a completar", () => {
    expect(html(null, [])).toBe("");
  });
  it("fica quando há contrato a completar, ou para quem cadastra", () => {
    expect(html(null, [{ id: "p1", nome: "Pessoa Um" }])).toContain("Novo colaborador");
    expect(html("/pessoas/nova?tipo=cliente", [])).toContain("Novo colaborador");
  });
});
