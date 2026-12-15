import { describe, expect, it } from "vitest";
import { lerNumero } from "./entrada";
import { PADRAO_DO_CPF_OU_CNPJ, aplicarMolde, completarCasas, digitosDoMolde, mascarar, mascararNumero, MOLDES, padraoDoMolde, valorDeInicio } from "./mascaras";

describe("moldes (CPF, CNPJ, CEP, PIS, CBO)", () => {
  it("encaixa os dígitos e só põe o separador antes de um dígito", () => {
    expect(mascarar("cpf", "1")).toBe("1");
    expect(mascarar("cpf", "123")).toBe("123");
    expect(mascarar("cpf", "1234")).toBe("123.4");
    expect(mascarar("cpf", "12345678901")).toBe("123.456.789-01");
    expect(mascarar("cnpj", "11222333000181")).toBe("11.222.333/0001-81");
    expect(mascarar("cep", "80010000")).toBe("80010-000");
    expect(mascarar("pis", "12345678901")).toBe("123.45678.90-1");
    expect(mascarar("cbo", "411010")).toBe("4110-10");
  });

  it("descarta letras e o que passa do molde", () => {
    expect(mascarar("cpf", "abc123.456.789-01999")).toBe("123.456.789-01");
    expect(mascarar("cbo", "4110-105")).toBe("4110-10");
    expect(aplicarMolde("", MOLDES.cep)).toBe("");
  });

  it("refaz a máscara de um texto já mascarado (apagar no meio, colar)", () => {
    expect(mascarar("cpf", "123.456.78-01")).toBe("123.456.780-1");
    expect(mascarar("cnpj", "11.222.333/0001-81")).toBe("11.222.333/0001-81");
  });

  it("CPF ou CNPJ: o desenho do CPF até 11 dígitos, o do CNPJ depois", () => {
    expect(mascarar("cpfOuCnpj", "12345678901")).toBe("123.456.789-01");
    expect(mascarar("cpfOuCnpj", "112223330001")).toBe("11.222.333/0001");
    expect(mascarar("cpfOuCnpj", "11222333000181")).toBe("11.222.333/0001-81");
    const re = new RegExp(`^(?:${PADRAO_DO_CPF_OU_CNPJ})$`, "v");
    expect(re.test("123.456.789-01")).toBe(true);
    expect(re.test("11.222.333/0001-81")).toBe(true);
    expect(re.test("11.222.333/0001")).toBe(false);
  });

  it("conta os dígitos de cada molde", () => {
    expect(digitosDoMolde("cpf")).toBe(11);
    expect(digitosDoMolde("cnpj")).toBe(14);
    expect(digitosDoMolde("cep")).toBe(8);
    expect(digitosDoMolde("pis")).toBe(11);
    expect(digitosDoMolde("cbo")).toBe(6);
  });

  it("o pattern aceita o molde completo e recusa o pela metade", () => {
    for (const tipo of ["cpf", "cnpj", "cep", "pis", "cbo"] as const) {
      const re = new RegExp(`^(?:${padraoDoMolde(tipo)})$`, "v");
      expect(re.test(mascarar(tipo, "9".repeat(digitosDoMolde(tipo))))).toBe(true);
      expect(re.test(mascarar(tipo, "9".repeat(digitosDoMolde(tipo) - 1)))).toBe(false);
    }
  });
});

describe("números", () => {
  it("inteiro: só dígitos, sem zero à esquerda e com teto", () => {
    expect(mascarar("inteiro", "1a2")).toBe("12");
    expect(mascarar("inteiro", "007")).toBe("7");
    expect(mascarar("inteiro", "0")).toBe("0");
    expect(mascarar("inteiro", "1,5")).toBe("15");
    expect(mascarar("inteiro", "123", { maxDigitos: 2 })).toBe("12");
  });

  it("dígitos: código numérico, com o zero à esquerda e o teto", () => {
    expect(mascarar("digitos", "0115")).toBe("0115");
    expect(mascarar("digitos", "01a1-5", { maxDigitos: 3 })).toBe("011");
    expect(valorDeInicio("digitos", "0079")).toBe("0079");
  });

  it("decimal e percentual: uma vírgula só, o ponto vira vírgula, teto de casas", () => {
    expect(mascarar("percentual", "7.5")).toBe("7,5");
    expect(mascarar("percentual", "7,555")).toBe("7,55");
    expect(mascarar("percentual", "1,2,3")).toBe("1,23");
    expect(mascarar("percentual", ",5")).toBe("0,5");
    expect(mascarar("percentual", "40%")).toBe("40");
    expect(mascarar("decimal", "1,23456")).toBe("1,2345");
    expect(mascarar("decimal", "1,23456", { casas: 1 })).toBe("1,2");
    expect(mascarar("decimal", "12,")).toBe("12,");
  });

  it("dinheiro: pontos de milhar sozinhos, o ponto digitado sai, duas casas", () => {
    expect(mascarar("dinheiro", "1234")).toBe("1.234");
    expect(mascarar("dinheiro", "1234567,891")).toBe("1.234.567,89");
    expect(mascarar("dinheiro", "1.2345")).toBe("12.345");
    expect(mascarar("dinheiro", "R$ 12.34")).toBe("1.234");
    expect(mascarar("dinheiro", "0012")).toBe("12");
    expect(mascararNumero("", "dinheiro")).toBe("");
  });

  it("apagar um dígito do milhar refaz os pontos", () => {
    expect(mascarar("dinheiro", "12.34")).toBe("1.234");
    expect(mascarar("dinheiro", "1.23")).toBe("123");
  });

  it("completa as casas ao sair do dinheiro", () => {
    expect(completarCasas("1.234")).toBe("1.234,00");
    expect(completarCasas("1.234,5")).toBe("1.234,50");
    expect(completarCasas("")).toBe("");
    expect(completarCasas(",5")).toBe("0,50");
  });

  it("o texto mascarado é lido pelo lerNumero das ações", () => {
    expect(lerNumero(mascarar("dinheiro", "1234567,8"))).toBe(1234567.8);
    expect(lerNumero(completarCasas(mascarar("dinheiro", "1500")))).toBe(1500);
    expect(lerNumero(mascarar("dinheiro", "1234"))).toBe(1234);
    expect(lerNumero(mascarar("percentual", "7.5"))).toBe(7.5);
    expect(lerNumero(mascarar("decimal", "0,0833"))).toBe(0.0833);
  });
});

describe("valor de início", () => {
  it("o decimal do JavaScript vira o número em português", () => {
    expect(valorDeInicio("dinheiro", "1234.5")).toBe("1.234,50");
    expect(valorDeInicio("dinheiro", 1500)).toBe("1.500,00");
    expect(valorDeInicio("percentual", "40.5")).toBe("40,5");
    expect(valorDeInicio("decimal", "0.0833")).toBe("0,0833");
  });

  it("o texto já em português fica como está", () => {
    expect(valorDeInicio("dinheiro", "1.234,56")).toBe("1.234,56");
    expect(valorDeInicio("percentual", "7,5")).toBe("7,5");
  });

  it("documentos ganham o molde; vazio e nulo ficam vazios", () => {
    expect(valorDeInicio("cpf", "12345678901")).toBe("123.456.789-01");
    expect(valorDeInicio("cbo", "4110-10")).toBe("4110-10");
    expect(valorDeInicio("cpf", null)).toBe("");
    expect(valorDeInicio("dinheiro", "")).toBe("");
  });
});
