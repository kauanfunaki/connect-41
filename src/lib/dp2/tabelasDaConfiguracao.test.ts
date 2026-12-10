import { describe, expect, it } from "vitest";
import { AGENTES_QUE_PEDEM_DESCRICAO, lerAgentesComDescricao } from "./esocial/sst";
import { lerCbo } from "./cargosEFuncoes";
import { OCUPACOES_COMUNS, TABELA_24, buscarOcupacoes, cboComTraco, fpasDoCodigo, jornadaDoHorario, juntarAgentes, separarAgentes } from "./tabelasDaConfiguracao";

describe("FPAS e terceiros (CFGF1)", () => {
  it("o FPAS do comércio preenche o código 0115 e os 5,8% de terceiros", () => {
    expect(fpasDoCodigo("515")).toMatchObject({ codTercs: "0115", terceiros: 5.8 });
    expect(fpasDoCodigo("507")).toMatchObject({ codTercs: "0079", terceiros: 5.8 });
  });
  it("FPAS fora da lista não deduz nada (fica o digitado)", () => {
    expect(fpasDoCodigo("999")).toBeNull();
    expect(fpasDoCodigo("")).toBeNull();
  });
});

describe("CBO pelo nome da ocupação (CAR2)", () => {
  it('acha "auxiliar administrativo" e grava 4110-10', () => {
    const achadas = buscarOcupacoes("auxiliar administrativo");
    expect(achadas.map((o) => o.codigo)).toContain("411010");
    expect(cboComTraco("411010")).toBe("4110-10");
  });
  it("acha sem acento e pelo código", () => {
    expect(buscarOcupacoes("tecnico de enfermagem").map((o) => o.codigo)).toContain("322205");
    expect(buscarOcupacoes("4211").map((o) => o.codigo)).toContain("421125");
  });
  it("todo código da lista é um CBO 2002 válido, sem repetir", () => {
    for (const o of OCUPACOES_COMUNS) expect(lerCbo(o.codigo), o.titulo).toBe(o.codigo);
    expect(new Set(OCUPACOES_COMUNS.map((o) => o.codigo)).size).toBe(OCUPACOES_COMUNS.length);
  });
});

describe("Tabela 24 por nome (SST2)", () => {
  it("os códigos têm o formato da Tabela 24 e não se repetem", () => {
    for (const a of TABELA_24) expect(a.codigo).toMatch(/^\d{2}\.\d{2}\.\d{3}$/);
    expect(new Set(TABELA_24.map((a) => a.codigo)).size).toBe(TABELA_24.length);
  });
  it("todo código que pede descrição está na lista para escolher", () => {
    for (const c of AGENTES_QUE_PEDEM_DESCRICAO) expect(TABELA_24.some((a) => a.codigo === c), c).toBe(true);
  });
  it("separa os da lista e os outros códigos, e junta de volta no texto que o ambiente grava", () => {
    const gravado = "01.18.001: poeira de sílica, 02.01.001, 01.19.014";
    const { escolhidos, descricoes, outros } = separarAgentes(lerAgentesComDescricao(gravado).agentes);
    expect(escolhidos).toEqual(["01.18.001", "02.01.001"]);
    expect(descricoes).toEqual({ "01.18.001": "poeira de sílica" });
    expect(outros).toBe("01.19.014");
    const junto = juntarAgentes(escolhidos, descricoes, outros);
    expect(lerAgentesComDescricao(junto)).toEqual(lerAgentesComDescricao(gravado));
  });
});

describe("Jornada pelo horário (HOR1)", () => {
  it("sem domingo é a folga fixa no domingo; com domingo, demais tipos", () => {
    expect(jornadaDoHorario("1111100", false)).toBe("3");
    expect(jornadaDoHorario("1111110", false)).toBe("3");
    expect(jornadaDoHorario("1111111", false)).toBe("9");
  });
  it("a escala 12 x 36 é marcada à parte", () => {
    expect(jornadaDoHorario("1111111", true)).toBe("2");
  });
});
