import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { MeuDiaEditavel, type BlocoDoMeuDia } from "./MeuDiaEditavel";

const BLOCOS: BlocoDoMeuDia[] = [
  { key: "agora", rotulo: "Pede você agora", descricao: "O que está atrasado ou parado.", coluna: "main", comFontes: true },
  { key: "reunioes", rotulo: "Próximas reuniões", descricao: "As reuniões marcadas.", coluna: "side", comFontes: false },
];

const naTela = () =>
  renderToStaticMarkup(
    h(
      ToastProvider,
      null,
      h(MeuDiaEditavel, {
        titulo: "Meu dia",
        subtitulo: "hoje",
        antes: h("span", null, "TROCA-DE-VISAO"),
        depois: h("span", null, "BOTAO-DA-AGENDA"),
        topo: null,
        colunas: { main: ["agora"], side: ["reunioes"] },
        fontesLigadas: [],
        blocos: BLOCOS,
        fontes: [],
        nos: { agora: h("p", null, "lista"), reunioes: h("p", null, "reunioes") },
        modelos: [],
        salvar: async () => null,
        restaurar: async () => null,
      })
    )
  );

// MEL-1282 (09/12/2026): saiu o "Configurar" da equipe e do padrão do setor, e
// o "Personalizar" ficou no lugar dele — depois da troca Meu dia/Meu time e
// antes da Agenda.
describe("o cabeçalho do Meu dia", () => {
  it("o Personalizar fica entre a troca de visão e a Agenda", () => {
    const html = naTela();
    const visao = html.indexOf("TROCA-DE-VISAO");
    const personalizar = html.indexOf("Personalizar");
    const agenda = html.indexOf("BOTAO-DA-AGENDA");
    expect(visao).toBeGreaterThan(-1);
    expect(personalizar).toBeGreaterThan(visao);
    expect(agenda).toBeGreaterThan(personalizar);
  });

  it("não há mais o Configurar nem o cadeado do padrão do setor", () => {
    const html = naTela();
    expect(html).not.toContain("Configurar");
    expect(html).not.toContain("fixo do setor");
  });
});
