import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlocoArrumavel, MOLDURA_DO_BLOCO, moverNaLista } from "./ArrumacaoDeBlocos";

const nada = () => {};
const bloco = (children?: React.ReactNode) =>
  renderToStaticMarkup(
    h(
      BlocoArrumavel,
      {
        rotulo: "Próxima reunião",
        arrastando: false,
        aceitaArraste: false,
        onArrastar: nada,
        onPassarPorCima: nada,
        onSoltar: nada,
        onMover: nada,
        onEsconder: nada,
        vazio: "Sem nada para mostrar agora.",
      },
      children
    )
  );

describe("moverNaLista", () => {
  it("leva o item para a posição pedida, dentro da lista", () => {
    expect(moverNaLista(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moverNaLista(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it("fora dos limites, nada muda", () => {
    expect(moverNaLista(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(moverNaLista(["a", "b"], -1, 0)).toEqual(["a", "b"]);
  });
});

// BUG-1285 (09/12/2026): na edição do Início, o contorno de um bloco encostava
// no do vizinho e o cabeçalho ficava colado ao cartão, com o topo colorido
// cortado.
describe("a moldura do bloco na edição", () => {
  it("o contorno é borda tracejada por dentro, sem outline que vaze para o vizinho", () => {
    expect(MOLDURA_DO_BLOCO).toContain("border-dashed");
    expect(MOLDURA_DO_BLOCO).toContain("border-2");
    expect(MOLDURA_DO_BLOCO).not.toMatch(/outline/);
    const html = bloco(h("section", null, "cartão"));
    expect(html).not.toMatch(/outline-offset/);
    expect(html).toContain("border-dashed");
  });

  it("o cabeçalho tem respiro para o cartão e o cartão para o contorno", () => {
    expect(MOLDURA_DO_BLOCO).toMatch(/(^| )p-2( |$)/);
    expect(MOLDURA_DO_BLOCO).toMatch(/(^| )gap-2( |$)/);
    expect(MOLDURA_DO_BLOCO).toMatch(/(^| )flex-col( |$)/);
    // O cabeçalho é uma faixa arredondada inteira, não mais colada no topo (`rounded-t-lg`).
    const html = bloco(h("section", null, "cartão"));
    expect(html).not.toContain("rounded-t-lg");
    expect(html).toContain("rounded-md bg-brand-subtle");
  });

  it("o conteúdo fica à vista, sem clique, e cresce para a fileira ter a mesma altura", () => {
    const html = bloco(h("section", null, "cartão"));
    expect(html).toMatch(/<div inert="" class="[^"]*\*:flex-1[^"]*"><section>cartão<\/section><\/div>/);
  });

  it("sem conteúdo, diz o que falta", () => {
    expect(bloco()).toContain("Sem nada para mostrar agora.");
  });
});
