import { describe, expect, it } from "vitest";
import { erroDoFormatoDaIe, normalizarIe, resumoFiscal, ufRecusaIsento, validarDadosFiscais } from "./inscricaoEstadual";

// MEL-1295 (09/12/2026): IE no formato da UF e o indicador de contribuinte da NF-e.

const fiscais = (stateRegistration: string | null, icmsTaxpayer: string | null = null, simplesNacional: string | null = null) => ({
  stateRegistration,
  icmsTaxpayer,
  simplesNacional,
});

describe("normalizarIe", () => {
  it("tira máscara e espaço, mantém o P do produtor rural e lê isento", () => {
    expect(normalizarIe(" 110.042.490.114 ")).toBe("110042490114");
    expect(normalizarIe("p-01100424.3/002")).toBe("P011004243002");
    expect(normalizarIe("Isento")).toBe("ISENTO");
    expect(normalizarIe(null)).toBe("");
  });
});

describe("erroDoFormatoDaIe", () => {
  it("aceita o tamanho de cada UF", () => {
    const boas: [string, string][] = [
      ["SP", "110042490114"],
      ["PR", "1234567890"],
      ["RS", "2243658792"],
      ["MG", "0623079040081"],
      ["RJ", "12345678"],
      ["SC", "251040852"],
      ["BA", "12345663"],
      ["BA", "100000306"],
      ["DF", "0730000100109"],
      ["AC", "0100482300112"],
      ["PE", "032141840"],
      ["PE", "18100100000049"],
      ["RO", "00000000625213"],
      ["MT", "0013000001"],
      ["TO", "29010227836"],
    ];
    for (const [uf, ie] of boas) expect(erroDoFormatoDaIe(ie, uf), `${uf} ${ie}`).toBeNull();
  });

  it("recusa o tamanho errado dizendo quantos dígitos a UF usa", () => {
    expect(erroDoFormatoDaIe("123456789", "PR")).toMatch(/PR tem 10 dígitos/);
    expect(erroDoFormatoDaIe("1234567", "BA")).toMatch(/BA tem 8 ou 9 dígitos/);
    expect(erroDoFormatoDaIe("12345678901", "SP")).toMatch(/SP tem 12 dígitos/);
  });

  it("produtor rural só em SP, com P e 12 dígitos", () => {
    expect(erroDoFormatoDaIe("P011004243002", "SP")).toBeNull();
    expect(erroDoFormatoDaIe("P011004243002", null)).toBeNull();
    expect(erroDoFormatoDaIe("P011004243002", "PR")).toMatch(/produtor rural de SP/);
    expect(erroDoFormatoDaIe("P0110042", "SP")).toMatch(/12 dígitos/);
  });

  it("sem UF, só o tamanho que alguma UF usa; zeros não é inscrição", () => {
    expect(erroDoFormatoDaIe("12345678", null)).toBeNull();
    expect(erroDoFormatoDaIe("1234567", null)).toMatch(/8 a 14/);
    expect(erroDoFormatoDaIe("000000000", "SC")).toMatch(/só com zeros/);
  });
});

describe("validarDadosFiscais", () => {
  it("tudo vazio é não informado", () => {
    expect(validarDadosFiscais(fiscais(null), null)).toEqual({ ok: true, dados: { stateRegistration: null, icmsTaxpayer: null, simplesNacional: null } });
  });

  it("IE sem indicador vale como contribuinte (1)", () => {
    expect(validarDadosFiscais(fiscais("251.040.852"), "SC")).toMatchObject({ ok: true, dados: { stateRegistration: "251040852", icmsTaxpayer: "1" } });
  });

  it("contribuinte (1) pede a IE", () => {
    expect(validarDadosFiscais(fiscais("", "1"), "SC")).toMatchObject({ ok: false, erro: expect.stringMatching(/Informe a inscrição/) });
  });

  it("\"ISENTO\" vira o indicador 2 sem IE; com o indicador 1 é recusado", () => {
    expect(validarDadosFiscais(fiscais("ISENTO"), "PR")).toMatchObject({ ok: true, dados: { stateRegistration: null, icmsTaxpayer: "2" } });
    expect(validarDadosFiscais(fiscais("isento", "1"), "PR").ok).toBe(false);
  });

  it("isento (2) não aceita IE", () => {
    expect(validarDadosFiscais(fiscais("1234567890", "2"), "PR")).toMatchObject({ ok: false, erro: expect.stringMatching(/isento não tem/) });
  });

  it("não contribuinte (9) com ou sem IE", () => {
    expect(validarDadosFiscais(fiscais(null, "9"), "PR")).toMatchObject({ ok: true, dados: { icmsTaxpayer: "9", stateRegistration: null } });
    expect(validarDadosFiscais(fiscais("1234567890", "9"), "PR")).toMatchObject({ ok: true, dados: { icmsTaxpayer: "9", stateRegistration: "1234567890" } });
  });

  it("recusa indicador e Simples fora da lista", () => {
    expect(validarDadosFiscais(fiscais(null, "3"), null).ok).toBe(false);
    expect(validarDadosFiscais(fiscais(null, null, "talvez"), null).ok).toBe(false);
    expect(validarDadosFiscais(fiscais(null, null, "n"), null)).toMatchObject({ ok: true, dados: { simplesNacional: "N" } });
  });
});

describe("ufRecusaIsento e resumoFiscal", () => {
  it("SP recusa isento (rejeição 805); PR não", () => {
    expect(ufRecusaIsento("sp")).toBe(true);
    expect(ufRecusaIsento("PR")).toBe(false);
    expect(ufRecusaIsento(null)).toBe(false);
  });

  it("o resumo da linha do bloco", () => {
    expect(resumoFiscal({ stateRegistration: "1234567890", icmsTaxpayer: "1", simplesNacional: "S" })).toBe("Contribuinte · IE 1234567890 · Simples");
    expect(resumoFiscal({ icmsTaxpayer: "2" })).toBe("Isento");
    expect(resumoFiscal({})).toBe("Não informado");
  });
});
