import { describe, expect, it } from "vitest";
import { CONQUISTAS, SEM_FATOS, codigosQueTem, conquistaPorCodigo, conquistasDe, type CodigoDaConquista, type FatosDasConquistas } from "./conquistas";

const nada = SEM_FATOS;
const tem = (f: Partial<FatosDasConquistas>) => codigosQueTem({ ...nada, ...f });
/** Só a conquista pedida entra com estes fatos (e não entra um passo antes). */
const soEla = (codigo: CodigoDaConquista, sim: Partial<FatosDasConquistas>, quase: Partial<FatosDasConquistas>) => {
  expect(tem(sim)).toContain(codigo);
  expect(tem(quase)).not.toContain(codigo);
};

describe("conquistas", () => {
  it("códigos únicos", () => {
    const codigos = CONQUISTAS.map((c) => c.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it("25 no catálogo: as 12 de antes, Comum, e as 13 novas, com raridade (7C)", () => {
    expect(CONQUISTAS).toHaveLength(25);
    expect(CONQUISTAS.slice(0, 12).every((c) => c.raridade === "comum")).toBe(true);
    expect(CONQUISTAS.slice(12).every((c) => c.raridade !== "comum")).toBe(true);
    expect(CONQUISTAS.slice(12).map((c) => [c.titulo, c.raridade])).toEqual([
      ["Velocista", "lendaria"], ["Mão cirúrgica", "epica"], ["Trinca de ouro", "lendaria"], ["Dono do pódio", "epica"],
      ["Trimestre firme", "epica"], ["Ano firme", "lendaria"], ["Lógica sem erro", "epica"], ["Atalho relâmpago", "epica"],
      ["Dia cheio", "rara"], ["Mês sem falta", "epica"], ["Virada", "rara"], ["Querido da equipe", "rara"], ["Três metas", "rara"],
    ]);
  });

  it("sem nada feito, nenhuma", () => {
    expect(conquistasDe(nada).filter((c) => c.tem)).toEqual([]);
  });

  it("os marcos de PPM e de sequência", () => {
    expect(tem({ temResultado: true, maiorPpm: 62, desafiosFeitos: 9, maiorSequencia: 7 })).toEqual(["primeiro-teste", "primeiro-desafio", "sequencia-7", "ppm-40", "ppm-60"]);
  });

  it("as que a pessoa tem vêm primeiro", () => {
    const lista = conquistasDe({ ...nada, podios: 1, primeirosLugares: 1 });
    expect(lista.slice(0, 2).map((c) => c.codigo)).toEqual(["podio", "primeiro-lugar"]);
    expect(lista).toHaveLength(CONQUISTAS.length);
  });

  it("a definição pelo código gravado", () => {
    expect(conquistaPorCodigo("velocista")?.titulo).toBe("Velocista");
    expect(conquistaPorCodigo("nao-existe")).toBeNull();
  });
});

describe("as 13 conquistas novas (7C)", () => {
  it("Velocista: o fato (100 PPM com 95% ou mais) vem do servidor", () => soEla("velocista", { velocista: true }, {}));
  it("Mão cirúrgica: 3 rodadas seguidas com 100%", () => soEla("mao-cirurgica", { maiorSerieDePrecisaoTotal: 3 }, { maiorSerieDePrecisaoTotal: 2 }));
  it("Trinca de ouro: 1º em 3 testes no mesmo mês", () => soEla("trinca-de-ouro", { primeirosNoMesmoMes: 3 }, { primeirosNoMesmoMes: 2 }));
  it("Dono do pódio: 3 meses seguidos no pódio do mesmo teste", () => soEla("dono-do-podio", { maiorSerieNoPodio: 3 }, { maiorSerieNoPodio: 2 }));
  it("Trimestre firme: 60 dias de trabalho seguidos", () => soEla("sequencia-60", { maiorSequencia: 60 }, { maiorSequencia: 59 }));
  it("Ano firme: 200 dias de trabalho seguidos (e leva as de 7, 30 e 60 junto)", () => {
    soEla("sequencia-200", { maiorSequencia: 200 }, { maiorSequencia: 199 });
    expect(tem({ maiorSequencia: 200 })).toEqual(["sequencia-7", "sequencia-30", "sequencia-60", "sequencia-200"]);
  });
  it("Lógica sem erro: o fato (Difícil, todas certas, menos de 1:30) vem do servidor", () => soEla("logica-sem-erro", { logicaDificilRapida: true }, {}));
  it("Atalho relâmpago: 35 acertos no Difícil", () => soEla("atalho-relampago", { maiorAcertoNosAtalhosDificil: 35 }, { maiorAcertoNosAtalhosDificil: 34 }));
  it("Atalho relâmpago não sai com 35 acertos em outro nível", () => expect(tem({ maiorAcertoNosAtalhos: 40 })).not.toContain("atalho-relampago"));
  it("Dia cheio: as 12 tentativas valendo no mesmo dia", () => soEla("dia-cheio", { maiorDiaCheio: 12 }, { maiorDiaCheio: 11 }));
  it("Mês sem falta: um mês completo", () => soEla("mes-sem-falta", { mesesSemFalta: 1 }, { mesesSemFalta: 0 }));
  it("Virada: 25% de evolução", () => soEla("virada", { maiorEvolucaoPessoal: 25 }, { maiorEvolucaoPessoal: 24.9 }));
  it("Querido da equipe: 20 parabéns num mês", () => soEla("querido-da-equipe", { maisParabensNumMes: 20 }, { maisParabensNumMes: 19 }));
  it("Três metas: 3 batidas no prazo, seguidas", () => soEla("tres-metas", { maiorSerieDeMetas: 3 }, { maiorSerieDeMetas: 2 }));
});
