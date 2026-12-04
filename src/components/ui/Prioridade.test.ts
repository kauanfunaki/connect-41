import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prioridade } from "./Prioridade";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const html = (props: React.ComponentProps<typeof Prioridade>) => renderToStaticMarkup(React.createElement(Prioridade, props));

// A prioridade do Connect: bandeira e texto (04/12/2026, MEL-1067, escolha B).
describe("Prioridade", () => {
  it("escreve o nome do nível ao lado da bandeira", () => {
    const h = html({ nivel: "media" });
    expect(h).toContain("Média");
    expect(h).toContain("lucide-flag");
  });

  it("bandeira vazada em Baixa e Média, cheia em Alta e Urgente", () => {
    expect(html({ nivel: "baixa" })).toContain('fill="none"');
    expect(html({ nivel: "media" })).toContain('fill="none"');
    expect(html({ nivel: "alta" })).toContain('fill="currentColor"');
    expect(html({ nivel: "urgente" })).toContain('fill="currentColor"');
  });

  it("Alta em âmbar e Urgente em vermelho, também no texto; Média com o azul só na bandeira", () => {
    expect(html({ nivel: "alta" })).toContain("text-warning-fg");
    expect(html({ nivel: "urgente" })).toContain("text-danger");
    const media = html({ nivel: "media" });
    expect(media).toContain("text-brand");
    expect(media).toContain("text-fg-secondary");
  });

  it("não é um Selo", () => {
    expect(html({ nivel: "urgente" })).not.toContain("rounded-full");
  });

  it("sem prioridade, diz isso; só o ícone, nada", () => {
    expect(html({ nivel: null })).toContain("Sem prioridade");
    expect(html({ nivel: null, soIcone: true })).toBe("");
  });

  it("só o ícone tem o nome para o leitor de tela e na dica", () => {
    const h = html({ nivel: "alta", soIcone: true });
    expect(h).toContain('aria-label="Prioridade alta"');
    expect(h).toContain('data-dica="Prioridade alta"');
  });
});
