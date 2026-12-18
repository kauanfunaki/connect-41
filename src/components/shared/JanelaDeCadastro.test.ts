import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// A janela e o painel do sistema desenham num portal; aqui basta saber qual
// dos dois a peça escolheu, com que largura e se começa aberto.
type Casca = { open: boolean; onClose: () => void; title: string; maxWidth?: string; width?: string; fundo?: string; children?: React.ReactNode };
const fechamentos: Array<() => void> = [];
vi.mock("@/components/ui/Modal", () => ({
  Modal: (p: Casca) => {
    fechamentos.push(p.onClose);
    return React.createElement("div", { "data-casca": "modal", "data-aberta": String(p.open), "data-largura": p.maxWidth, title: p.title }, p.open ? p.children : null);
  },
}));
vi.mock("@/components/ui/SlideOver", () => ({
  SlideOver: (p: Casca) => {
    fechamentos.push(p.onClose);
    return React.createElement("div", { "data-casca": "lado", "data-aberta": String(p.open), "data-largura": p.width, "data-fundo": p.fundo, title: p.title }, p.children);
  },
}));

const { JanelaDeCadastro } = await import("./JanelaDeCadastro");

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const formulario = React.createElement("form", null, "campos");

// 18/12/2026, MEL-1473 (lote 3): o PainelDeCadastro (admin) entrou aqui.
describe("JanelaDeCadastro pelo endereço (voltarPara)", () => {
  it("abre ao lado por padrão, aberto, sem botão, no painel estreito de fundo leve", () => {
    const h = renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({ titulo: "Nova tag", voltarPara: "/setor/x/tags" }, { children: formulario })));
    expect(h).toContain('data-casca="lado"');
    expect(h).toContain('data-aberta="true"');
    expect(h).toContain('data-largura="max-w-lg"');
    expect(h).toContain('data-fundo="leve"');
    expect(h).toContain('title="Nova tag"');
    expect(h).toContain("<form>campos</form>");
    expect(h).not.toContain("<button");
  });

  it("largo ao lado é o max-w-2xl", () => {
    const h = renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({ titulo: "Novo usuário", voltarPara: "/admin/usuarios", largo: true }, { children: formulario })));
    expect(h).toContain('data-largura="max-w-2xl"');
  });

  it("no centro é o Modal: max-w-2xl, ou max-w-5xl quando largo", () => {
    const normal = renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({ titulo: "Novo treinamento", voltarPara: "/treinamentos", lugar: "centro" as const }, { children: formulario })));
    expect(normal).toContain('data-casca="modal"');
    expect(normal).toContain('data-aberta="true"');
    expect(normal).toContain('data-largura="max-w-2xl"');
    const largo = renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({ titulo: "Omie", voltarPara: "/admin/integracoes", lugar: "centro" as const, largo: true }, { children: formulario })));
    expect(largo).toContain('data-largura="max-w-5xl"');
  });

  it("fechar volta ao endereço da lista sem rolar", () => {
    fechamentos.length = 0;
    push.mockClear();
    renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({ titulo: "Editar tag", voltarPara: "/setor/x/tags?pagina=2" }, { children: formulario })));
    fechamentos.at(-1)?.();
    expect(push).toHaveBeenCalledWith("/setor/x/tags?pagina=2", { scroll: false });
  });
});

// O formulário do botão é uma função de `fechar`; vai pelo objeto de props.
const peloBotao = (p: { rotulo: string; titulo?: string; abertaDeInicio?: boolean; maxWidth?: string }) =>
  renderToStaticMarkup(React.createElement(JanelaDeCadastro, Object.assign({}, p, { children: () => formulario })));

describe("JanelaDeCadastro pelo botão", () => {
  it("desenha o botão + rótulo e a janela fechada, sem o formulário", () => {
    const h = peloBotao({ rotulo: "Novo feriado" });
    expect(h).toContain("<button");
    expect(h).toContain("Novo feriado");
    expect(h).toContain('data-casca="modal"');
    expect(h).toContain('data-aberta="false"');
    expect(h).toContain('data-largura="max-w-lg"');
    expect(h).not.toContain("<form>");
  });

  it("abertaDeInicio já mostra o formulário, com o título próprio", () => {
    const h = peloBotao({ rotulo: "Novo", titulo: "Novo quadro", abertaDeInicio: true, maxWidth: "max-w-2xl" });
    expect(h).toContain('data-aberta="true"');
    expect(h).toContain('title="Novo quadro"');
    expect(h).toContain('data-largura="max-w-2xl"');
    expect(h).toContain("<form>campos</form>");
  });
});
