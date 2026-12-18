import { describe, expect, it } from "vitest";
import {
  EXIBICAO_DE_SEMPRE,
  MAXIMO_DE_PASTAS,
  aplicarMudanca,
  dispensarSugestao,
  escolherModo,
  exibicaoNaTela,
  lerExibicao,
  modoDaPasta,
  sugerirGrade,
} from "./exibicao";

// Detalhes ou Grade, lembrado por pessoa em cada pasta (18/12/2026, MEL-1478, I3).

const pdf = (nome = "Guia.pdf") => ({ mime: "application/pdf", nome });
const foto = (nome = "Recibo.jpg") => ({ mime: "image/jpeg", nome });
const xml = (nome = "NFe.xml") => ({ mime: "application/xml", nome });

describe("o modo lembrado por pasta", () => {
  it("sem nada guardado, toda pasta abre em Detalhes, sem escolha", () => {
    expect(modoDaPasta(lerExibicao(null), "p1")).toEqual({ modo: "detalhes", escolhido: false });
  });

  it("a escolha vale só para a pasta em que foi feita", () => {
    const pref = escolherModo(lerExibicao(null), "enviados", "grade");
    expect(modoDaPasta(pref, "enviados")).toEqual({ modo: "grade", escolhido: true });
    expect(modoDaPasta(pref, "fiscal")).toEqual({ modo: "detalhes", escolhido: false });
  });

  it("no primeiro nível, a escolha vira o padrão da pessoa — e a pasta que tem a sua continua com ela", () => {
    let pref = escolherModo(lerExibicao(null), "fiscal", "detalhes");
    pref = escolherModo(pref, null, "grade");
    expect(pref.padrao).toBe("grade");
    expect(modoDaPasta(pref, "outra")).toEqual({ modo: "grade", escolhido: false });
    expect(modoDaPasta(pref, "fiscal")).toEqual({ modo: "detalhes", escolhido: true });
  });

  it("guarda até o limite: a pasta escolhida há mais tempo sai primeiro, e escolher de novo a põe no fim", () => {
    let pref = lerExibicao(null);
    for (let i = 0; i < MAXIMO_DE_PASTAS; i++) pref = escolherModo(pref, `p${i}`, "grade");
    pref = escolherModo(pref, "p0", "detalhes");
    pref = escolherModo(pref, "nova", "grade");
    expect(Object.keys(pref.pastas)).toHaveLength(MAXIMO_DE_PASTAS);
    expect(pref.pastas.p1).toBeUndefined();
    expect(pref.pastas.p0).toBe("detalhes");
    expect(pref.pastas.nova).toBe("grade");
  });

  it("o valor do banco é conferido: forma errada vira o de sempre, e o que vale fica", () => {
    expect(lerExibicao("grade")).toEqual(EXIBICAO_DE_SEMPRE);
    expect(lerExibicao([1, 2])).toEqual(EXIBICAO_DE_SEMPRE);
    const lido = lerExibicao({ padrao: "lista", tamanho: "xg", pastas: { a: "grade", b: "mosaico", "": "grade" }, dispensadas: ["a", 3, "a"] });
    expect(lido).toEqual({ padrao: "detalhes", tamanho: "m", pastas: { a: "grade" }, dispensadas: ["a"] });
  });

  it("aplica só o pedido com a forma certa", () => {
    const pref = lerExibicao(null);
    expect(aplicarMudanca(pref, { tipo: "modo", pastaId: "x", modo: "grade" })?.pastas.x).toBe("grade");
    expect(aplicarMudanca(pref, { tipo: "modo", pastaId: null, modo: "grade" })?.padrao).toBe("grade");
    expect(aplicarMudanca(pref, { tipo: "tamanho", tamanho: "g" })?.tamanho).toBe("g");
    expect(aplicarMudanca(pref, { tipo: "dispensar", pastaId: "x" })?.dispensadas).toEqual(["x"]);
    expect(aplicarMudanca(pref, { tipo: "modo", pastaId: "x", modo: "mosaico" })).toBeNull();
    expect(aplicarMudanca(pref, { tipo: "tamanho", tamanho: "xg" })).toBeNull();
    expect(aplicarMudanca(pref, { tipo: "dispensar", pastaId: "x".repeat(300) })).toBeNull();
    expect(aplicarMudanca(pref, "grade")).toBeNull();
  });
});

describe("a sugestão “Ver em grade”", () => {
  const pref = lerExibicao(null);

  it("aparece quando pelo menos 60% dos arquivos são foto ou PDF", () => {
    expect(sugerirGrade(pref, "p", [foto(), pdf(), foto(), xml(), xml()])).toBe(true); // 3 de 5
    expect(sugerirGrade(pref, "p", [foto(), pdf(), xml(), xml()])).toBe(false); // 2 de 4
  });

  it("vale a extensão quando o tipo gravado não diz", () => {
    expect(sugerirGrade(pref, "p", [{ mime: "application/octet-stream", nome: "scan.PDF" }, foto(), foto()])).toBe(true);
  });

  it("não aparece com poucos arquivos, no primeiro nível, nem onde a pessoa já escolheu ou fechou", () => {
    expect(sugerirGrade(pref, "p", [foto(), pdf()])).toBe(false);
    expect(sugerirGrade(pref, null, [foto(), pdf(), foto()])).toBe(false);
    expect(sugerirGrade(escolherModo(pref, "p", "detalhes"), "p", [foto(), pdf(), foto()])).toBe(false);
    expect(sugerirGrade(dispensarSugestao(pref, "p"), "p", [foto(), pdf(), foto()])).toBe(false);
  });

  it("não aparece quando a pasta já abre em grade (o padrão da pessoa)", () => {
    expect(sugerirGrade(escolherModo(pref, null, "grade"), "p", [foto(), pdf(), foto()])).toBe(false);
  });

  it("a tela recebe o modo, o tamanho e a sugestão — e a sugestão nunca troca o modo", () => {
    expect(exibicaoNaTela(pref, "p", [foto(), foto(), foto()])).toEqual({ modo: "detalhes", tamanho: "m", sugerirGrade: true });
  });
});
