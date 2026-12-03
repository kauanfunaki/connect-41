import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FormFooter, molduraDoRodapeFixo } from "./FormFooter";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

type Props = React.ComponentProps<typeof FormFooter>;
const html = (props: Partial<Props> = {}) => renderToStaticMarkup(React.createElement(FormFooter, { pending: false, ...props } as Props));
/** As classes do primeiro elemento (a barra). */
const classesDaBarra = (h: string) => (/^<div class="([^"]*)"/.exec(h)?.[1] ?? "").split(" ");

// O rodapé fixo pelo componente (02/12/2026, melhoria-974): eram sete barras
// `sticky` montadas à mão, cada uma com uma margem negativa diferente.
describe("FormFooter — rodapé fixo", () => {
  it("sem `fixo`, a linha de cima e nada de sticky", () => {
    const c = classesDaBarra(html());
    expect(c).toContain("border-t");
    expect(c).not.toContain("sticky");
  });

  it("`fixo` (true) encosta na moldura da página, o p-6 do PageContainer", () => {
    const c = classesDaBarra(html({ fixo: true }));
    expect(c).toEqual(expect.arrayContaining(["sticky", "bottom-0", "z-10", "border-t", "py-3", "-mx-6", "-mb-6", "px-6", "bg-surface"]));
  });

  it("cada recipiente tem a sua margem, com a mesma moldura", () => {
    const esperado = {
      pagina: ["-mx-6", "-mb-6", "px-6", "bg-surface"],
      modal: ["-mx-5", "-mb-5", "px-5", "bg-surface-elevated"],
      lateral: ["-mx-5", "-mb-4", "px-5", "bg-surface-elevated"],
      cartao: ["-mx-4", "-mb-4", "px-4", "bg-surface", "rounded-b-lg"],
    } as const;
    for (const [onde, classes] of Object.entries(esperado)) {
      const c = classesDaBarra(html({ fixo: onde as keyof typeof esperado }));
      expect(c).toEqual(expect.arrayContaining(["sticky", "bottom-0", "border-t", "py-3", ...classes]));
      // A moldura exportada é a mesma da barra (o pé do painel dos Honorários usa).
      expect(molduraDoRodapeFixo(onde as keyof typeof esperado).split(" ")).toEqual(expect.arrayContaining(classes as unknown as string[]));
    }
  });

  it("na barra fixa os botões têm 44px no celular; fora dela, não", () => {
    expect(html({ fixo: "lateral", onCancel: () => {} }).match(/max-md:h-11/g)).toHaveLength(2);
    expect(html({ onCancel: () => {} })).not.toContain("max-md:h-11");
  });
});

describe("FormFooter — botões", () => {
  it("o principal por último, depois do Cancelar", () => {
    const h = html({ onCancel: () => {}, submitLabel: "Salvar regra" });
    expect(h.indexOf("Cancelar")).toBeLessThan(h.indexOf("Salvar regra"));
  });

  it("dentro de formulário o principal é submit; com `onSubmit`, é botão comum", () => {
    expect(html({ submitLabel: "Salvar" })).toMatch(/<button type="submit"[^>]*>[\s\S]*Salvar/);
    const porClique = html({ submitLabel: "Publicar versão 2", onSubmit: () => {} });
    expect(porClique).not.toContain('type="submit"');
    expect(porClique).toMatch(/<button type="button"[^>]*>[\s\S]*Publicar versão 2/);
  });

  it("o erro toma o lugar da nota", () => {
    const h = html({ erro: "Confira as etapas.", nota: "Mudanças ainda não salvas." });
    expect(h).toContain('role="alert"');
    expect(h).toContain("Confira as etapas.");
    expect(h).not.toContain("Mudanças ainda não salvas.");
    expect(html({ nota: "Mudanças ainda não salvas." })).toContain("Mudanças ainda não salvas.");
  });
});

// A ação a mais do rodapé (02/12/2026, melhoria-993, pedido do Contábil Core).
describe("FormFooter — ação secundária", () => {
  const rotulos = (h: string) => [...h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, "").trim());

  it("fica entre o Cancelar e o principal", () => {
    const h = html({ onCancel: () => {}, submitLabel: "Salvar e continuar", secundaria: { rotulo: "Pular este", onClick: () => {} } });
    expect(rotulos(h)).toEqual(["Cancelar", "Pular este", "Salvar e continuar"]);
  });

  it("é botão comum, secundário, e trava enquanto envia", () => {
    const h = html({ pending: true, secundaria: { rotulo: "Manter como complementar", onClick: () => {} } });
    const botao = /<button[^>]*>(?:(?!<\/button>)[\s\S])*Manter como complementar/.exec(h)?.[0] ?? "";
    expect(botao).toContain('type="button"');
    expect(botao).toContain("disabled");
  });

  it("sem `secundaria`, só Cancelar e o principal", () => {
    expect(rotulos(html({ onCancel: () => {} }))).toEqual(["Cancelar", "Salvar"]);
  });
});

// O envio verde e a ação a mais livre durante o envio (03/12/2026, melhoria-977):
// o "Resolver o chamado" e o Novo chamado escreviam o rodapé à mão por isso.
describe("FormFooter — Resolver o chamado e Novo chamado", () => {
  const botao = (h: string, rotulo: string) => new RegExp("<button[^>]*>(?:(?!</button>)[^])*" + rotulo).exec(h)?.[0] ?? "";

  it("submitVariant success pinta o envio de verde", () => {
    const h = html({ submitLabel: "Resolver o chamado", submitVariant: "success", onCancel: () => {}, cancelLabel: "Voltar" });
    expect(botao(h, "Resolver o chamado")).toContain("text-success-fg");
  });

  it("a ação a mais com noEnvio fica livre enquanto envia; sem, trava", () => {
    const livre = html({ pending: true, secundaria: { rotulo: "Abrir sem esperar", onClick: () => {}, noEnvio: true } });
    expect(botao(livre, "Abrir sem esperar")).not.toContain('disabled=""');
    const presa = html({ pending: true, secundaria: { rotulo: "Abrir sem esperar", onClick: () => {} } });
    expect(botao(presa, "Abrir sem esperar")).toContain('disabled=""');
  });

  it("size lg chega aos botões", () => {
    const h = html({ size: "lg", onCancel: () => {} });
    expect(botao(h, "Cancelar")).toContain("h-10");
    expect(botao(h, "Salvar")).toContain("h-10");
  });
});
