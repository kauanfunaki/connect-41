import { describe, expect, it } from "vitest";
import { LETRAS_DO_MAIS, MAXIMO_DE_ETIQUETAS_NO_CARTAO, etiquetasDoCartao, letrasParaEtiquetas } from "./etiquetasDoCartao";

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
    // "Cadastro" (8+4) e "Folha" (5+4) somam 21; o "+N" (5) passaria de 22.
    const r = etiquetasDoCartao(e("Cadastro", "Folha", "DP"), 22);
    expect(nomes(r.visiveis)).toEqual(["Cadastro"]);
    expect(nomes(r.escondidas)).toEqual(["Folha", "DP"]);
    expect(r.mostraMais).toBe(true);
  });

  it("com todas cabendo, não há +N", () => {
    const r = etiquetasDoCartao(e("DP", "Folha"), 22);
    expect(nomes(r.visiveis)).toEqual(["DP", "Folha"]);
    expect(r.escondidas).toEqual([]);
    expect(r.mostraMais).toBe(false);
  });

  it("sem espaço para a etiqueta, só o +N", () => {
    const r = etiquetasDoCartao(e("Fechamento"), LETRAS_DO_MAIS);
    expect(r.visiveis).toEqual([]);
    expect(nomes(r.escondidas)).toEqual(["Fechamento"]);
    expect(r.mostraMais).toBe(true);
  });

  it("sem espaço nem para o +N, ele também sai: nada é cortado (BUG-1122)", () => {
    const r = etiquetasDoCartao(e("DP"), LETRAS_DO_MAIS - 1);
    expect(r.visiveis).toEqual([]);
    expect(nomes(r.escondidas)).toEqual(["DP"]);
    expect(r.mostraMais).toBe(false);
  });
});

describe("letrasParaEtiquetas", () => {
  it("cada peça da linha desconta o seu espaço", () => {
    const vazia = letrasParaEtiquetas({ prazo: false, prioridade: false, subatividades: false });
    const cheia = letrasParaEtiquetas({ prazo: true, prioridade: true, subatividades: true });
    expect(vazia).toBeGreaterThan(cheia);
    expect(cheia).toBeGreaterThanOrEqual(0);
  });

  it("o prazo vencido desconta o aviso, e a linha cheia não deixa lugar nem para o +N (BUG-1122)", () => {
    const noPrazo = letrasParaEtiquetas({ prazo: true, prioridade: true, subatividades: false });
    const vencido = letrasParaEtiquetas({ prazo: true, prazoAtrasado: true, prioridade: true, subatividades: false });
    expect(vencido).toBeLessThan(noPrazo);
    const cheia = letrasParaEtiquetas({ prazo: true, prazoAtrasado: true, prioridade: true, subatividades: true });
    expect(etiquetasDoCartao(e("DP"), cheia).mostraMais).toBe(false);
  });
});
