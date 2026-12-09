import { describe, expect, it } from "vitest";
import { cadastroDoClienteNoOmie, fiscalDoOmie, telefoneDoOmie } from "./cadastroDoCliente";

// MEL-1295 (09/12/2026): a ficha do Connect como `clientes_cadastro` do Omie.

describe("fiscalDoOmie", () => {
  it("contribuinte (1) leva a IE e S", () => {
    expect(fiscalDoOmie({ stateRegistration: "9012345678", icmsTaxpayer: "1" })).toEqual({ inscricao_estadual: "9012345678", contribuinte: "S" });
  });

  it("isento (2) é a IE ISENTO com S", () => {
    expect(fiscalDoOmie({ stateRegistration: null, icmsTaxpayer: "2" })).toEqual({ inscricao_estadual: "ISENTO", contribuinte: "S" });
  });

  it("não contribuinte (9) é N, com a IE se houver", () => {
    expect(fiscalDoOmie({ stateRegistration: null, icmsTaxpayer: "9" })).toEqual({ contribuinte: "N" });
    expect(fiscalDoOmie({ stateRegistration: "123", icmsTaxpayer: "9" })).toEqual({ inscricao_estadual: "123", contribuinte: "N" });
  });

  it("sem indicador não manda contribuinte", () => {
    expect(fiscalDoOmie({})).toEqual({});
    expect(fiscalDoOmie({ stateRegistration: "123" })).toEqual({ inscricao_estadual: "123" });
  });
});

describe("telefoneDoOmie", () => {
  it("separa o DDD do número", () => {
    expect(telefoneDoOmie("(41) 33334444")).toEqual({ ddd: "41", numero: "33334444" });
    expect(telefoneDoOmie("41 999998888")).toEqual({ ddd: "41", numero: "999998888" });
    expect(telefoneDoOmie("33334444")).toEqual({ ddd: null, numero: "33334444" });
    expect(telefoneDoOmie(null)).toEqual({ ddd: null, numero: null });
  });
});

describe("cadastroDoClienteNoOmie", () => {
  it("monta o clientes_cadastro com os campos fiscais e corta no tamanho do Omie", () => {
    const c = cadastroDoClienteNoOmie({
      nome: "GAS FORTE DISTRIBUIDORA DE COMBUSTIVEIS E DERIVADOS DE PETROLEO LTDA",
      documento: "12345678000190",
      email: "financeiro@gasforte.com.br",
      tradeName: "GAS FORTE",
      phone: "(41) 33334444",
      zipCode: "80010-000",
      addressStreet: "RUA XV DE NOVEMBRO",
      addressNumber: "1000",
      addressComplement: null,
      neighborhood: "CENTRO",
      city: "CURITIBA",
      stateCode: "PR",
      bankCode: "341",
      bankAgency: null,
      bankAccount: null,
      pixKey: "financeiro@gasforte.com.br",
      stateRegistration: "9012345678",
      icmsTaxpayer: "1",
      simplesNacional: "N",
    });
    expect(c).toEqual({
      razao_social: "GAS FORTE DISTRIBUIDORA DE COMBUSTIVEIS E DERIVADOS DE PETRO",
      cnpj_cpf: "12345678000190",
      nome_fantasia: "GAS FORTE",
      email: "financeiro@gasforte.com.br",
      telefone1_ddd: "41",
      telefone1_numero: "33334444",
      cep: "80010-000",
      endereco: "RUA XV DE NOVEMBRO",
      endereco_numero: "1000",
      bairro: "CENTRO",
      estado: "PR",
      cidade: "CURITIBA (PR)",
      inscricao_estadual: "9012345678",
      contribuinte: "S",
      optante_simples_nacional: "N",
      dadosBancarios: { codigo_banco: "341", cChavePix: "financeiro@gasforte.com.br" },
    });
    expect((c.razao_social as string).length).toBe(60);
  });

  it("Simples não informado não vai — o Omie gravaria N", () => {
    const c = cadastroDoClienteNoOmie({ nome: "Maria", documento: "52998224725", email: null });
    expect(c).toEqual({ razao_social: "Maria", cnpj_cpf: "52998224725" });
  });
});
