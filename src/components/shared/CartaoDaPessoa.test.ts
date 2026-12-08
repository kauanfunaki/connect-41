import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CartaoDaPessoa, ContextoDoCartaoDePerfil, EsqueletoDoCartao, type LerCartao } from "./CartaoDaPessoa";
import { ConteudoDoCartaoDePerfil, ENDERECO_DAS_OPCOES } from "./ConteudoDoCartaoDePerfil";
import type { CartaoDePerfil } from "@/lib/perfil/cartao";

// O cartão de perfil (08/12/2026, FUN-1193): o gatilho só existe no app
// interno (com o provedor), e o miolo mostra só o que existe.

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const h = React.createElement;
const ler: LerCartao = async () => ({ erro: "não usado" });
type PropsDoGatilho = Omit<React.ComponentProps<typeof CartaoDaPessoa>, "children">;
const gatilho = (props: PropsDoGatilho, filho: React.ReactNode) => h(CartaoDaPessoa, { ...props, children: filho });
const comProvedor =(filho: React.ReactElement) => renderToStaticMarkup(h(ContextoDoCartaoDePerfil.Provider, { value: ler }, filho));

describe("CartaoDaPessoa", () => {
  it("fora do app interno (sem provedor: portal, páginas públicas) o nome fica como texto", () => {
    const html = renderToStaticMarkup(gatilho({ usuarioId: "u1", nome: "Ana" }, "Ana"));
    expect(html).toBe("Ana");
  });

  it("sem id (pessoa do Hub, contato) também fica como texto", () => {
    expect(comProvedor(gatilho({ usuarioId: null, nome: "Ana" }, "Ana"))).toBe("Ana");
  });

  it("no app interno vira um botão sem caixa que abre o cartão, com o nome dito ao leitor de tela", () => {
    const html = comProvedor(gatilho({ usuarioId: "u1", nome: "Ana Souza" }, "Ana Souza"));
    expect(html).toMatch(/^<span class="inline-flex"><button type="button" aria-haspopup="dialog" aria-expanded="false"/);
    expect(html).toContain('<span class="sr-only">Abrir o cartão de </span>Ana Souza');
    expect(html).toContain("hover:underline");
    expect(html).toContain("focus-visible:outline-brand");
    expect(html).toContain("gap-2");
  });

  it("a foto ao lado do nome (`repete`) abre com o mouse, fora do Tab e do leitor de tela", () => {
    const html = comProvedor(gatilho({ usuarioId: "u1", nome: "Ana", repete: true }, "foto"));
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("sr-only");
  });

  it("o espaço entre foto e nome pode vir de quem usa", () => {
    const html = comProvedor(gatilho({ usuarioId: "u1", nome: "Ana", className: "gap-1.5 rounded-full" }, "Ana"));
    expect(html).toContain("gap-1.5 rounded-full");
    expect(html).not.toContain(" gap-2 ");
  });

  it("enquanto busca, o esqueleto avisa o leitor de tela", () => {
    expect(renderToStaticMarkup(h(EsqueletoDoCartao))).toContain("Carregando o cartão…");
  });
});

const CARTAO: CartaoDePerfil = {
  id: "u1", ehVoce: false, nome: "Ana Souza", fotoUrl: null, papel: "SECTOR_USER",
  setores: [{ code: "dp", label: "DP", color: "#123456" }],
  aniversario: null, desde: null, cargo: null, perguntas: null, conquistas: [],
};

describe("ConteudoDoCartaoDePerfil", () => {
  const html = (c: Partial<CartaoDePerfil>) => renderToStaticMarkup(h(ConteudoDoCartaoDePerfil, { cartao: { ...CARTAO, ...c } }));

  it("tudo desligado: foto (iniciais), nome e setores — nada de 'Não informado'", () => {
    const s = html({});
    expect(s).toContain("Ana Souza");
    expect(s).toContain(">AS<");
    expect(s).toContain("DP");
    expect(s).not.toContain("<dl");
    expect(s).not.toContain("Não informado");
    expect(s).not.toContain("Conquistas");
  });

  it("cada campo ligado vira uma linha com o rótulo em caixa alta (o painel do FilterButton)", () => {
    const s = html({ cargo: "Analista de DP", desde: "março de 2021", aniversario: "12 de março", perguntas: "eSocial" });
    for (const [rotulo, valor] of [["Cargo", "Analista de DP"], ["No escritório desde", "março de 2021"], ["Aniversário", "12 de março"], ["Pode me perguntar sobre", "eSocial"]]) {
      expect(s).toContain(`<dt class="c41-rotulo">${rotulo}</dt><dd class="break-words text-ui text-fg">${valor}</dd>`);
    }
  });

  it("só o campo ligado aparece", () => {
    const s = html({ cargo: "Analista de DP" });
    expect(s).toContain(">Cargo<");
    expect(s).not.toContain("No escritório desde");
    expect(s).not.toContain("Aniversário");
  });

  it("as conquistas mais raras, com o selo da raridade", () => {
    const s = html({ conquistas: [{ codigo: "velocista", titulo: "Velocista", raridade: "lendaria" }] });
    expect(s).toContain("Conquistas mais raras");
    expect(s).toContain("Velocista");
    expect(s).toContain("Lendária");
  });

  it("no próprio cartão, o caminho para mudar o que os colegas veem", () => {
    expect(html({ ehVoce: true })).toContain(`href="${ENDERECO_DAS_OPCOES}"`);
    expect(html({})).not.toContain("Mudar o que os colegas veem");
  });

  it("quem vê o escritório inteiro aparece com Todos os setores", () => {
    expect(html({ papel: "ADMIN" })).toContain("Todos os setores");
  });
});
