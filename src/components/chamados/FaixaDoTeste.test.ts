import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(app)/chamados/actions", () => ({ mudar: async () => ({ ok: true }) }));

import { FaixaDoTeste } from "./FaixaDoTeste";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// A faixa de teste do chamado (07/12/2026, escolha A do tema 16, MEL-1215).
const faixa = (p: Partial<React.ComponentProps<typeof FaixaDoTeste>> = {}) => renderToStaticMarkup(React.createElement(FaixaDoTeste, {
  chamado: { id: "t1", draftId: "d1", version: 3, testInstructions: "- Gerar a guia de novembro\n- Conferir o valor com o extrato" },
  prazo: { dia: "10/12", falta: "faltam 3 dias", vencido: false },
  responde: true, conduz: false, retornoPendente: null, ocupado: false, concluindo: false, onProrrogar: () => {}, onConcluir: () => {},
  ...p,
}));

describe("FaixaDoTeste — quem testa", () => {
  it("o cartão de “sua vez” com o prazo e os dias que faltam, na cor de atenção (não o roxo de tela em teste)", () => {
    const h = faixa();
    expect(h).toContain("Sua vez: teste a entrega");
    expect(h).toContain("Até 10/12 · faltam 3 dias");
    expect(h).toContain("border-t-warning");
    expect(h).not.toContain("teste-bg");
  });
  it("o “O que testar” vira uma lista para marcar", () => {
    const h = faixa();
    expect(h).toContain(">O que testar<");
    expect(h.match(/type="checkbox"/g)).toHaveLength(2);
    expect(h).toContain("Gerar a guia de novembro");
    expect(h).toContain("Conferir o valor com o extrato");
  });
  it("“Como foi?” com três cartões; nada escolhido, o envio espera", () => {
    const h = faixa();
    expect(h).toContain("Como foi?");
    expect(h.match(/type="radio"/g)).toHaveLength(3);
    for (const r of ["Funcionou", "Funcionou, com ressalva", "Não funcionou"]) expect(h).toContain(`>${r}<`);
    expect(h).toContain("Não consegui testar agora");
    expect(h).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Enviar retorno</);
    // O comentário e a imagem aparecem depois da escolha, na própria faixa (sem janela).
    expect(h).not.toContain("<textarea");
    expect(h).not.toContain('role="dialog"');
  });
  it("sem “O que testar”, sem a lista", () => {
    expect(faixa({ chamado: { id: "t1", draftId: "d1", version: 3, testInstructions: null } })).not.toContain("O que testar");
  });
});

describe("FaixaDoTeste — quem atende e o prazo vencido", () => {
  it("quem atende vê a espera, prorroga e conclui; não responde", () => {
    const h = faixa({ responde: false, conduz: true });
    expect(h).toContain(">Teste da entrega<");
    expect(h).not.toContain('type="radio"');
    expect(h).not.toContain('type="checkbox"');
    expect(h).toContain("Prorrogar");
    expect(h).toContain("Concluir sem retorno");
  });
  it("com o retorno que espera decisão, o “Concluir” e o que a pessoa disse", () => {
    const h = faixa({ responde: false, conduz: true, retornoPendente: { retorno: "nao_testou", texto: "Estava sem acesso.", quem: "Ana", quando: "08/12/2026 10:00" } });
    expect(h).toContain("Ana respondeu “Não consegui testar” em 08/12/2026 10:00");
    expect(h).toContain(">Concluir<");
  });
  it("vencido: o prazo que era e o selo", () => {
    const h = faixa({ prazo: { dia: "10/12", falta: null, vencido: true } });
    expect(h).toContain("O prazo era 10/12");
    expect(h).toContain("Teste vencido");
  });
});
