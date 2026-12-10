import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { GatilhoNaTela } from "@/lib/kanban/gatilhosServidor";

vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

import { GatilhosDoQuadro } from "./GatilhosDoQuadro";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// BUG-1300 (10/12/2026): no quadro que recebe os processos societários, a linha
// "Processos · Processo aberto" vinha da página, fora do componente, e o
// "Nenhum gatilho neste quadro ainda." aparecia logo embaixo dela.

const VAZIO = "Nenhum gatilho neste quadro ainda.";

const html = (gatilhos: GatilhoNaTela[], gatilhoDosProcessos: { ligado: boolean } | null = null) =>
  renderToStaticMarkup(
    React.createElement(GatilhosDoQuadro, {
      gatilhos,
      gatilhoDosProcessos,
      colunas: [{ id: "c1", name: "A fazer" }],
      pessoas: [],
      modelos: [],
      feriados: [],
      hoje: "2026-12-10",
      sugestoes: [],
      temChatDaCeci: false,
      nomeDoQuadro: "Processos societários",
      coordena: true,
      criar: async () => ({ ok: true }),
      alternar: async () => ({ ok: true }),
      excluir: async () => ({ ok: true }),
    } as unknown as React.ComponentProps<typeof GatilhosDoQuadro>),
  );

describe("GatilhosDoQuadro: a mensagem de vazio", () => {
  it("aparece com zero gatilhos", () => {
    expect(html([])).toContain(VAZIO);
  });

  it("some quando o quadro recebe os processos societários, mesmo sem gatilho próprio", () => {
    const h = html([], { ligado: true });
    expect(h).toContain("Processos · Processo aberto");
    expect(h).toContain("Ligado");
    expect(h).not.toContain(VAZIO);
  });

  it("some também com os processos desligados: a linha continua lá", () => {
    const h = html([], { ligado: false });
    expect(h).toContain("Desligado");
    expect(h).not.toContain(VAZIO);
  });
});
