import { describe, expect, it } from "vitest";
import { filtrarQuestoes, lerValorDaQuestao, ordenarQuestoes, recorteDasQuestoes, resumoDasQuestoes } from "./questoes";
import { comProcedencias, ehChaveDeRegra, regrasFiscais } from "./regras";

const q = (id: string, situacao: "aberta" | "respondida", bloqueia: boolean, perguntadoEm: string) => ({ id, situacao, bloqueia, perguntadoEm });
const lista = [
  q("a", "respondida", true, "2026-12-01T10:00:00Z"),
  q("b", "aberta", false, "2026-12-03T10:00:00Z"),
  q("c", "aberta", true, "2026-12-02T10:00:00Z"),
  q("d", "aberta", true, "2026-12-04T10:00:00Z"),
];

describe("Questões fiscais", () => {
  it("conta abertas, respondidas e só as abertas que bloqueiam a entrega", () => {
    expect(resumoDasQuestoes(lista)).toEqual({ abertas: 3, respondidas: 1, bloqueiam: 2 });
  });
  it("a faixa filtra; a respondida que bloqueava não bloqueia mais", () => {
    expect(filtrarQuestoes(lista, "bloqueiam").map((x) => x.id)).toEqual(["c", "d"]);
    expect(filtrarQuestoes(lista, "respondidas").map((x) => x.id)).toEqual(["a"]);
    expect(filtrarQuestoes(lista, null)).toHaveLength(4);
    expect(recorteDasQuestoes("bloqueiam")).toBe("bloqueiam");
    expect(recorteDasQuestoes("todas")).toBeNull();
  });
  it("as que bloqueiam primeiro, depois as abertas, depois as respondidas; a mais nova antes", () => {
    expect(ordenarQuestoes(lista).map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
  });
  it("o valor: vazio é não se sabe, diferente de zero", () => {
    expect(lerValorDaQuestao("")).toBeNull();
    expect(lerValorDaQuestao("R$ 1.234,56")).toBe(1234.56);
    expect(lerValorDaQuestao("1234.5")).toBe(1234.5);
    expect(lerValorDaQuestao("0")).toBe(0);
    expect(lerValorDaQuestao("abc")).toBeUndefined();
  });
});

describe("procedência das regras", () => {
  it("a anotação entra pela chave da regra e tira o 'sem procedência'", () => {
    const regras = regrasFiscais();
    const [primeira, segunda] = regras;
    const anotadas = comProcedencias(regras, new Map([[primeira.id, { fonte: "Parecer de exemplo", observacao: null, por: "Pessoa", em: "2026-12-05T10:00:00Z" }]]));
    expect(anotadas[0]).toMatchObject({ procedencia: "Parecer de exemplo", anotacao: { por: "Pessoa" } });
    expect(anotadas[1]).toEqual(segunda);
    expect(ehChaveDeRegra(primeira.id)).toBe(true);
    expect(ehChaveDeRegra("cfop:0000")).toBe(false);
  });
});
