import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { OQueOsColegasVeem, type ValoresDoPerfil } from "./OQueOsColegasVeem";
import { OPCOES_DESLIGADAS, type CartaoDePerfil, type OpcoesDoPerfil } from "@/lib/perfil/cartao";

// Sua conta › "O que os colegas veem" (08/12/2026, FUN-1193): tudo nasce
// desligado, a opção sem dado aparece travada com o caminho, e a prévia mostra
// só o que está ligado.

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const CARTAO: CartaoDePerfil = {
  id: "u1", ehVoce: true, nome: "Ana Souza", fotoUrl: null, papel: "SECTOR_USER", setores: [],
  aniversario: null, desde: null, cargo: null, perguntas: null, conquistas: [],
};
const VALORES: ValoresDoPerfil = { aniversario: "12 de março", desde: "março de 2021", cargo: "Analista de DP" };
const acao = async () => null;

function html(opcoes: OpcoesDoPerfil, valores = VALORES, cartao: CartaoDePerfil | null = CARTAO) {
  return renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(OQueOsColegasVeem, { opcoes, valores, cartao, action: acao })));
}

describe("OQueOsColegasVeem", () => {
  it("por padrão tudo desligado: as quatro chaves e o que cada uma quer dizer", () => {
    const s = html(OPCOES_DESLIGADAS);
    expect(s.match(/role="switch"/g)).toHaveLength(4);
    expect(s.match(/aria-checked="false"/g)).toHaveLength(4);
    expect(s).toContain("Os colegas não veem o seu aniversário.");
    expect(s).toContain("Os colegas não veem o seu cargo.");
    for (const campo of ["aniversario", "desde", "cargo", "perguntas"]) expect(s).toContain(`name="${campo}" value="0"`);
  });

  it("a prévia, com tudo desligado, não mostra nenhum dos campos — e não traz o atalho do próprio cartão", () => {
    const s = html(OPCOES_DESLIGADAS);
    expect(s).toContain("Como os colegas veem");
    expect(s).not.toContain("12 de março");
    expect(s).not.toContain("Analista de DP");
    expect(s).not.toContain("Mudar o que os colegas veem");
  });

  it("ligado: o valor na linha e na prévia", () => {
    const s = html({ ...OPCOES_DESLIGADAS, cargo: true, perguntas: true, textoDasPerguntas: "eSocial" });
    expect(s).toContain("Os colegas veem: Analista de DP");
    expect(s).toContain('<dd class="break-words text-ui text-fg">Analista de DP</dd>');
    expect(s).toContain('<dd class="break-words text-ui text-fg">eSocial</dd>');
    expect(s).toContain("7 de 120");
    expect(s).not.toContain("março de 2021");
  });

  it("sem dado na ficha ou na conta, a chave aparece travada com o caminho", () => {
    const s = html(OPCOES_DESLIGADAS, { aniversario: null, desde: null, cargo: null });
    expect(s.match(/role="switch"[^>]*disabled=""/g)).toHaveLength(3);
    expect(s).toContain("Informe a data no bloco Aniversário, acima, para poder mostrar.");
    expect(s).toContain("Sem data de entrada na sua ficha de colaborador. Quem cuida do DP pode completar.");
    expect(s).toContain("Sem cargo na sua ficha de colaborador. Quem cuida do DP pode completar.");
  });

  it("sem o cartão de hoje (a migration ainda não rodou), sem prévia", () => {
    expect(html(OPCOES_DESLIGADAS, VALORES, null)).not.toContain("Como os colegas veem");
  });
});
