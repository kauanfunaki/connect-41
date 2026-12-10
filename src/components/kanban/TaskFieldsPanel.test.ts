import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

import { TaskFieldsPanel } from "./TaskFieldsPanel";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// BUG-1299 (10/12/2026): o cartão do processo mostrava "Vazio" no prazo e na
// prioridade. A prioridade lia o `priority` do cartão — escala do quadro, sem
// Média — e o prazo, só o combinado, quando a fila mostrava o do tipo estourado.

type DoProcesso = NonNullable<React.ComponentProps<typeof TaskFieldsPanel>["doProcesso"]>;

const acao = async () => {};
const html = (doProcesso: DoProcesso) =>
  renderToStaticMarkup(
    React.createElement(TaskFieldsPanel, {
      canAct: true,
      itemId: "i1",
      stages: [{ id: "s1", name: "Em andamento", type: "IN_PROGRESS" }],
      currentStageId: "s1",
      moveAction: async () => ({}),
      dueDate: null,
      startDate: null,
      recurring: false,
      recurrenceFrequency: null,
      // O processo "Média" grava 0 no cartão (prioridadeDoCartao): sem prioridade no quadro.
      priority: 0,
      datesAction: async () => ({}),
      estimateMinutes: null,
      estimateAction: acao,
      activeTimer: null,
      currentUserId: "u1",
      startTimerAction: acao,
      stopTimerAction: acao,
      allTags: [],
      selectedTagIds: [],
      tagToggleAction: acao,
      allUsers: [],
      selectedUserIds: [],
      assigneeToggleAction: acao,
      selectedWatcherIds: [],
      watcherToggleAction: acao,
      doProcesso,
    } as unknown as React.ComponentProps<typeof TaskFieldsPanel>),
  );

const estourado = { dias: 25, situacao: "estourado" as const, previstoMin: 10, previstoMax: 20 };

const ROTULOS = ["Situação", "Prazo", "Rastrear tempo", "Responsáveis", "Prioridade", "Etiquetas"];

/** O texto de uma linha de campo (até o rótulo da próxima), sem as tags. */
function campo(h: string, rotulo: string): string {
  const i = h.indexOf(`>${rotulo}<`);
  expect(i, `o campo ${rotulo} aparece`).toBeGreaterThan(-1);
  const fim = ROTULOS.map((r) => h.indexOf(`>${r}<`, i + 1)).filter((j) => j > i).sort((a, b) => a - b)[0] ?? h.length;
  return h.slice(i, fim).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("TaskFieldsPanel: o cartão do processo mostra os campos do processo (BUG-1299)", () => {
  it("prioridade Média do processo aparece como Média, travada", () => {
    const h = html({ href: "/processos/processo-12", prazoDoTipo: estourado, combinado: null, prioridade: "NORMAL" });
    const prioridade = campo(h, "Prioridade");
    expect(prioridade).toContain("Média");
    expect(prioridade).not.toContain("Vazio");
    expect(prioridade).toContain("Mudar no processo");
  });

  it("o prazo do tipo estourado aparece mesmo sem prazo combinado", () => {
    const h = html({ href: "/processos/processo-12", prazoDoTipo: estourado, combinado: null, prioridade: "NORMAL" });
    const prazo = campo(h, "Prazo");
    expect(prazo).toContain("25 de 10–20 dias úteis · estourado");
    expect(prazo).not.toContain("Vazio");
    expect(prazo).toContain("Mudar no processo");
  });

  it("com prazo combinado, mostra a data e a frase do processo", () => {
    const h = html({
      href: null,
      prazoDoTipo: estourado,
      combinado: { data: "2026-12-05T15:00:00.000Z", texto: "prazo venceu há 5 dias", situacao: "vencido" },
      prioridade: "ALTA",
    });
    const prazo = campo(h, "Prazo");
    expect(prazo).toContain("prazo venceu há 5 dias");
    expect(prazo).toMatch(/05/);
    expect(prazo).toContain("Vem do processo");
    expect(campo(h, "Prioridade")).toContain("Alta");
  });
});
