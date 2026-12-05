import { describe, expect, it } from "vitest";
import { abaDasRegras, definicoesDoDePara, filtrarDePara, hrefDaAbaDasRegras, regrasFiscais, resumoDasRegras } from "./regras";
import { cfopEfetivo } from "./local/calculo";

const DEPARA = {
  "556": { descricao: "Compra de material para uso ou consumo", cfops: ["6556", "5556"] },
  "126": { descricao: "Compra para utilização na prestação de serviço", cfops: ["5102", "6102"] },
  "653": { descricao: "Compra de combustível ou lubrificante", cfops: ["5102", "5656"] },
};
const DESEMPATE = { definicao_por_ncm: { "653": ["2710", "2207"] }, definicao_padrao: { "5102": "126" } };

describe("abas de Regras e De-Para", () => {
  it("De-Para CFOP é a padrão e não leva `aba` no endereço", () => {
    expect(abaDasRegras(undefined)).toBe("depara");
    expect(abaDasRegras("qualquer")).toBe("depara");
    expect(abaDasRegras("regras")).toBe("regras");
    expect(hrefDaAbaDasRegras("depara")).toBe("/sped-fiscal/regras");
    expect(hrefDaAbaDasRegras("regras")).toBe("/sped-fiscal/regras?aba=regras");
  });
});

describe("De-Para CFOP", () => {
  const definicoes = definicoesDoDePara(DEPARA);

  it("lista as definições pela ordem do código, com os CFOPs em ordem", () => {
    expect(definicoes.map((d) => d.definicao)).toEqual(["126", "556", "653"]);
    expect(definicoes[1].cfops).toEqual(["5556", "6556"]);
  });

  it("filtra por CFOP (pelo começo), pela definição e pela descrição sem acento", () => {
    expect(filtrarDePara(definicoes, "5102").map((d) => d.definicao)).toEqual(["126", "653"]);
    expect(filtrarDePara(definicoes, "65").map((d) => d.definicao)).toEqual(["556", "653"]);
    expect(filtrarDePara(definicoes, "556").map((d) => d.definicao)).toEqual(["556"]);
    expect(filtrarDePara(definicoes, "combustivel").map((d) => d.definicao)).toEqual(["653"]);
    expect(filtrarDePara(definicoes, "  ")).toHaveLength(3);
  });

  it("lê o de-para que a escrituração local usa", () => {
    const reais = definicoesDoDePara();
    expect(reais.length).toBeGreaterThan(0);
    // Toda definição com um CFOP só é a que o cálculo local devolve para ele.
    const unico = reais.flatMap((d) => d.cfops.map((c) => ({ c, d: d.definicao }))).find(({ c }) => reais.filter((d) => d.cfops.includes(c)).length === 1)!;
    expect(cfopEfetivo(unico.c, "", "entrada", "xml", null)).toBe(`${{ "5": "1", "6": "2", "7": "3" }[unico.c[0]] ?? unico.c[0]}${unico.d}`);
  });
});

describe("Regras", () => {
  const regras = regrasFiscais(DEPARA, DESEMPATE);

  it("inverte o de-para e acusa o CFOP que cai em mais de uma definição", () => {
    const ambiguo = regras.find((r) => r.id === "cfop:5102")!;
    expect(ambiguo).toMatchObject({ tipo: "CFOP", resultado: "126 ou 653", ambigua: ["653"] });
    expect(regras.find((r) => r.id === "cfop:5556")).toMatchObject({ resultado: "556", descricao: "Compra de material para uso ou consumo", ambigua: [] });
  });

  it("traz o padrão do CFOP ambíguo e os prefixos de NCM do desempate", () => {
    expect(regras.filter((r) => r.tipo === "CFOP ambíguo").map((r) => [r.chave, r.resultado])).toEqual([["5102", "126"]]);
    expect(regras.filter((r) => r.tipo === "NCM").map((r) => [r.chave, r.resultado])).toEqual([["2207", "653"], ["2710", "653"]]);
  });

  it("conta regras, sem procedência e chaves ambíguas", () => {
    expect(resumoDasRegras(regras)).toEqual({ regras: 8, semProcedencia: 8, ambiguas: 1 });
    expect(resumoDasRegras([{ ...regras.find((r) => r.id === "cfop:5556")!, procedencia: "Parecer de exemplo" }])).toEqual({ regras: 1, semProcedencia: 0, ambiguas: 0 });
  });

  it("todo CFOP ambíguo do de-para real tem padrão no desempate", () => {
    const reais = regrasFiscais();
    const padroes = new Set(reais.filter((r) => r.tipo === "CFOP ambíguo").map((r) => r.chave));
    const ambiguos = reais.filter((r) => r.tipo === "CFOP" && r.ambigua.length > 0).map((r) => r.chave);
    expect(ambiguos.length).toBe(resumoDasRegras(reais).ambiguas);
    expect(ambiguos.every((c) => padroes.has(c))).toBe(true);
  });
});
