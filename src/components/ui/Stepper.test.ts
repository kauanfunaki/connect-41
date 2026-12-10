import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { Stepper } = await import("./Stepper");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// A etapa desabilitada com o motivo (09/12/2026, MEL-1287): o Importar do Omie
// por empresa, até a prévia.
describe("Stepper", () => {
  const html = renderToStaticMarkup(
    React.createElement(Stepper, {
      steps: [
        { label: "Testar a conexão", status: "done", disabled: false },
        { label: "Ver a prévia", status: "current", disabled: false },
        { label: "Importar", status: "upcoming", disabled: true, dica: "Veja a prévia antes." },
        { label: "Sem motivo", status: "upcoming" },
      ],
    }),
  );

  it("com a dica, a etapa fica aria-disabled e leva o motivo", () => {
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('data-dica="Veja a prévia antes."');
    expect(html).toContain('aria-label="3. Importar — pendente. Veja a prévia antes."');
  });

  it("sem a dica, a desabilitada segue com o disabled de antes", () => {
    expect(html).toMatch(/disabled="" aria-label="4\. Sem motivo — pendente"/);
  });

  it("as etapas no centro, do sm para cima", () => {
    expect(html).toContain("sm:justify-center");
  });
});
