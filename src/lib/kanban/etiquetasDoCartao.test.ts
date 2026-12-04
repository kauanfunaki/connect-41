import { describe, expect, it } from "vitest";
import { MAXIMO_DE_ETIQUETAS_NO_CARTAO, etiquetasDoCartao, letrasParaEtiquetas } from "./etiquetasDoCartao";

const e = (...nomes: string[]) => nomes.map((name) => ({ name }));
const nomes = (l: { name: string }[]) => l.map((x) => x.name);

describe("etiquetasDoCartao", () => {
  it("mostra até duas etiquetas inteiras e põe o resto no +N", () => {
    const r = etiquetasDoCartao(e("Fiscal", "DP", "Folha", "Urgente"), 22);
    expect(nomes(r.visiveis)).toEqual(["Fiscal", "DP"]);
    expect(nomes(r.escondidas)).toEqual(["Folha", "Urgente"]);
    expect(r.visiveis.length).toBeLessThanOrEqual(MAXIMO_DE_ETIQUETAS_NO_CARTAO);
  });

  it("nunca corta: a etiqueta longa que não cabe vai inteira para o +N", () => {
    const r = etiquetasDoCartao(e("Fechamento de balanço anual"), 22);
    expect(r.visiveis).toEqual([]);
    expect(nomes(r.escondidas)).toEqual(["Fechamento de balanço anual"]);
  });

  it("deixa lugar para o +N quando sobra etiqueta", () => {
    // "Cadastro" (8+3) e "Folha" (5+3) somam 19; o "+N" (4) passaria de 22.
    const r = etiquetasDoCartao(e("Cadastro", "Folha", "DP"), 22);
    expect(nomes(r.visiveis)).toEqual(["Cadastro"]);
    expect(nomes(r.escondidas)).toEqual(["Folha", "DP"]);
  });

  it("com todas cabendo, não há +N", () => {
    const r = etiquetasDoCartao(e("DP", "Folha"), 22);
    expect(nomes(r.visiveis)).toEqual(["DP", "Folha"]);
    expect(r.escondidas).toEqual([]);
  });

  it("sem espaço na linha, só o +N", () => {
    const r = etiquetasDoCartao(e("DP"), 0);
    expect(r.visiveis).toEqual([]);
    expect(nomes(r.escondidas)).toEqual(["DP"]);
  });
});

describe("letrasParaEtiquetas", () => {
  it("cada peça da linha desconta o seu espaço", () => {
    const vazia = letrasParaEtiquetas({ prazo: false, prioridade: false, subatividades: false });
    const cheia = letrasParaEtiquetas({ prazo: true, prioridade: true, subatividades: true });
    expect(vazia).toBeGreaterThan(cheia);
    expect(cheia).toBeGreaterThanOrEqual(0);
  });
});
