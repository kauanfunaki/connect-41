import { describe, expect, it } from "vitest";
import { campeoesDoMes, campeoesNaLinha, cartoesDoTrofeu, galeriaDoHall, partesDoValor, type CategoriaDoHall } from "./hall";
import type { PosicaoNoRanking } from "./ranking";
import type { LinhaDaEvolucao } from "./evolucao";

const p = (posicao: number, userId: string, ppm: number): PosicaoNoRanking => ({
  posicao, userId, nivel: "medio", niveis: ["medio"], sectorCode: null, ppm, acertos: null, total: null, precisao: 96, pontos: ppm, tentativas: 3, duracaoMs: 60_000,
});
const e = (userId: string, evolucao: number, atual: number): LinhaDaEvolucao => ({
  posicao: 1, userId, sectorCode: null, atual, media: atual / (1 + evolucao / 100), evolucao, tentativas: 3, mesesNaMedia: 2,
});

describe("campeoesDoMes", () => {
  it("o pódio de cada teste e a maior evolução entre os testes", () => {
    const vazio = { digitacao: [], numeros: [], logica: [], atalhos: [] };
    const c = campeoesDoMes(
      { ...vazio, digitacao: [p(1, "ana", 70), p(2, "bia", 60), p(3, "caio", 50), p(4, "davi", 40)] },
      { ...vazio, digitacao: [e("bia", 12, 60)], numeros: [e("davi", 30.5, 40)] },
    );
    expect(c.filter((x) => x.categoria === "digitacao").map((x) => [x.posicao, x.userId, x.valor])).toEqual([
      [1, "ana", "70 PPM · 96%"],
      [2, "bia", "60 PPM · 96%"],
      [3, "caio", "50 PPM · 96%"],
    ]);
    expect(c.find((x) => x.categoria === "evolucao")).toEqual({ categoria: "evolucao", posicao: 1, userId: "davi", teste: "numeros", valor: "+30,5% em Números (40 PPM)" });
  });

  it("mês sem resultado: ninguém", () => {
    const vazio = { digitacao: [], numeros: [], logica: [], atalhos: [] };
    expect(campeoesDoMes(vazio, vazio)).toEqual([]);
  });
});

// A galeria do mês (7A, MEL-970): o mês em destaque, os cartões-troféu e a linha dos meses recolhidos.
type C = { categoria: CategoriaDoHall; posicao: number; nome: string };
const c = (categoria: CategoriaDoHall, posicao: number, nome: string): C => ({ categoria, posicao, nome });

describe("galeriaDoHall", () => {
  it("o mês mais recente em destaque; os anteriores do mais novo para o mais antigo", () => {
    const g = galeriaDoHall([{ mes: "2026-09" }, { mes: "2026-11" }, { mes: "2026-10" }]);
    expect(g.destaque).toEqual({ mes: "2026-11" });
    expect(g.anteriores.map((m) => m.mes)).toEqual(["2026-10", "2026-09"]);
  });

  it("o mês escolhido no filtro vai para o destaque, e os outros seguem na ordem (MEL-1123)", () => {
    const g = galeriaDoHall([{ mes: "2026-09" }, { mes: "2026-11" }, { mes: "2026-10" }], "2026-10");
    expect(g.destaque).toEqual({ mes: "2026-10" });
    expect(g.anteriores.map((m) => m.mes)).toEqual(["2026-11", "2026-09"]);
  });

  it("mês escolhido fora do Hall: vale o mais recente", () => {
    expect(galeriaDoHall([{ mes: "2026-11" }, { mes: "2026-10" }], "2025-01").destaque).toEqual({ mes: "2026-11" });
  });

  it("Hall vazio: sem destaque", () => {
    expect(galeriaDoHall([])).toEqual({ destaque: null, anteriores: [] });
  });
});

describe("cartoesDoTrofeu", () => {
  it("um cartão por categoria na ordem do Hall, o 1º como principal e os demais na ordem", () => {
    const cartoes = cartoesDoTrofeu([
      c("evolucao", 1, "Isa Prado"), c("logica", 2, "Rui Melo"), c("digitacao", 3, "Caio Dias"), c("digitacao", 1, "Ana Souza"), c("logica", 1, "Fabio Nunes"),
      c("digitacao", 2, "Bia Lima"),
    ]);
    expect(cartoes.map((k) => [k.categoria, k.principal.nome, k.demais.map((d) => d.posicao)])).toEqual([
      ["digitacao", "Ana Souza", [2, 3]],
      ["logica", "Fabio Nunes", [2]],
      ["evolucao", "Isa Prado", []],
    ]);
  });

  it("quem está fora do ranking vê só a própria linha: ela é a principal, com a posição dela", () => {
    const [k] = cartoesDoTrofeu([c("numeros", 3, "Eu Mesmo")]);
    expect(k.principal.posicao).toBe(3);
  });
});

describe("campeoesNaLinha", () => {
  it("o primeiro nome dos 1º lugares, sem repetir", () => {
    expect(campeoesNaLinha([c("digitacao", 1, "Ana Souza"), c("numeros", 1, "Ana Souza"), c("logica", 1, " Fabio Nunes"), c("logica", 2, "Rui Melo"), c("evolucao", 1, "Isa")]))
      .toBe("Ana, Fabio, Isa");
  });

  it("sem 1º lugar à vista: vazio", () => {
    expect(campeoesNaLinha([c("numeros", 3, "Eu Mesmo")])).toBe("");
  });
});

describe("partesDoValor", () => {
  it("o número grande e o resto", () => {
    expect(partesDoValor("digitacao", "81 PPM · 98%")).toEqual(["81 PPM", "98%"]);
    expect(partesDoValor("logica", "10 de 10 · 100%")).toEqual(["10 de 10", "100%"]);
    expect(partesDoValor("evolucao", "+18% em Digitação (58 PPM)")).toEqual(["+18%", "em Digitação (58 PPM)"]);
    expect(partesDoValor("atalhos", "31 acertos")).toEqual(["31 acertos", null]);
  });
});
