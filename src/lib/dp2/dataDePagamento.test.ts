import { describe, expect, it } from "vitest";
import {
  dtPgtoDoXml,
  enviadosComOutraData,
  lerAcerto,
  PENDENCIA_SEM_DATA,
  pendenciasDepoisDoAcerto,
  prazoDaRescisao,
  trocarDtPgto,
} from "./dataDePagamento";
import { eventoS1210, geradorDeId } from "./esocial/eventos";

describe("acerto da data de pagamento (melhoria-866)", () => {
  it("pede data que existe e o motivo", () => {
    expect(lerAcerto({ data: "2027-07-07", motivo: "Pago no dia 7" })).toEqual({
      ok: true,
      data: "2027-07-07",
      motivo: "Pago no dia 7",
    });
    expect(
      lerAcerto({ data: "2027-02-30", motivo: "Pago no dia 7" }),
    ).toMatchObject({ ok: false });
    expect(lerAcerto({ data: "2027-07-07", motivo: " " })).toMatchObject({
      ok: false,
    });
  });

  it("troca a data no S-1210 gerado, com e sem data", () => {
    const empregador = {
      cnpj: "12345678000195",
      nome: "Empresa",
      classTrib: "99",
      cnae: null,
      ratAliquota: 1,
      fap: 1,
      fpas: null,
      codTercs: null,
      iniValid: "2027-06",
    };
    const t = {
      personId: "p",
      nome: "Joana",
      cpf: "52998224725",
      matricula: "1",
      categoria: "101",
      itens: [],
      liquido: 2500,
      nascimento: null,
    } as unknown as Parameters<typeof eventoS1210>[3];
    const novoId = geradorDeId(
      "12345678000195",
      new Date("2027-07-01T12:00:00Z"),
    );
    const comData = eventoS1210(empregador, "2027-06", "2027-07-05", t, novoId);
    expect(dtPgtoDoXml(comData.xml)).toBe("2027-07-05");
    expect(dtPgtoDoXml(trocarDtPgto(comData.xml, "2027-07-07"))).toBe(
      "2027-07-07",
    );

    const semData = eventoS1210(empregador, "2027-06", null, t, novoId);
    expect(dtPgtoDoXml(semData.xml)).toBeNull();
    expect(semData.pendencias.some((p) => p.texto === PENDENCIA_SEM_DATA)).toBe(
      true,
    );
    const acertado = trocarDtPgto(semData.xml, "2027-07-07");
    expect(acertado).toMatch(/<dtPgto>2027-07-07<\/dtPgto><tpPgto>1<\/tpPgto>/);
    expect(
      pendenciasDepoisDoAcerto(semData.pendencias).pendencias.some(
        (p) => p.texto === PENDENCIA_SEM_DATA,
      ),
    ).toBe(false);
  });

  it("a situação depois do acerto e os enviados com outra data", () => {
    expect(
      pendenciasDepoisDoAcerto([{ texto: PENDENCIA_SEM_DATA, bloqueia: true }])
        .situacao,
    ).toBe("PRONTO");
    expect(
      pendenciasDepoisDoAcerto([
        { texto: PENDENCIA_SEM_DATA, bloqueia: true },
        { texto: "CPF", bloqueia: true },
      ]).situacao,
    ).toBe("PENDENCIA");
    const ev = (situacao: string, data: string) => ({
      situacao,
      xml: `<infoPgto><dtPgto>${data}</dtPgto></infoPgto>`,
    });
    const lista = [
      ev("ACEITO", "2027-07-05"),
      ev("ENVIADO", "2027-07-07"),
      ev("PRONTO", "2027-07-05"),
      ev("RETIFICADO", "2027-07-05"),
    ];
    expect(enviadosComOutraData(lista, "2027-07-07")).toEqual([lista[0]]);
    expect(enviadosComOutraData(lista, null)).toEqual([]);
  });

  it("o prazo da rescisão: 10 dias do término", () => {
    expect(prazoDaRescisao("2027-06-25")).toBe("2027-07-05");
  });
});
