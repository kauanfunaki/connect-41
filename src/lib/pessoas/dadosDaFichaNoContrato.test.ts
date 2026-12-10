import { describe, expect, it } from "vitest";
import { contaDaFichaParaOContrato, escolaridadeDoGrau, mesclarDadosPessoais, semOsAusentes } from "./dadosDaFichaNoContrato";

// Um dono por dado (09/12/2026, MEL-1280, X1 e EP2): a ficha grava o que é da
// pessoa no contrato do DP e não zera o que é do trabalho.

describe("o que é do trabalho e não veio no formulário", () => {
  it("fica como está (ausente não é vazio)", () => {
    const dados = { name: "Ana", currentSalary: null, workShift: null, employmentStatus: "ADMISSAO_EM_ANDAMENTO", dismissalDate: null, notes: null };
    const gravar = semOsAusentes(dados, (c) => c === "notes");
    expect(gravar).toEqual({ name: "Ana", notes: null });
  });

  it("o que veio continua", () => {
    expect(semOsAusentes({ workShift: "08h-17h" }, () => true)).toEqual({ workShift: "08h-17h" });
  });
});

describe("os dados pessoais no contrato", () => {
  it("mescla sem mexer no resto do JSON", () => {
    const r = mesclarDadosPessoais({ cbo: "411010", sexo: "F" }, { racaCor: "3", estadoCivil: "2", grauInstrucao: "09", codigoMunicipio: "3550308" });
    expect(r).toEqual({ cbo: "411010", sexo: "F", racaCor: "3", estadoCivil: "2", grauInstrucao: "09", codigoMunicipio: "3550308" });
  });

  it("vazio limpa, valor fora da lista vira nulo, município sem 7 dígitos não muda", () => {
    const r = mesclarDadosPessoais({ sexo: "F", codigoMunicipio: "3550308" }, { sexo: "", racaCor: "9", codigoMunicipio: "12" });
    expect(r).toEqual({ sexo: null, racaCor: null, codigoMunicipio: "3550308" });
  });

  it("a escolaridade da ficha sai do grau", () => {
    expect(escolaridadeDoGrau("07")).toBe("Médio completo");
    expect(escolaridadeDoGrau("99")).toBeNull();
  });
});

describe("a conta da ficha no formato do contrato", () => {
  it("separa o dígito e lê o código do banco", () => {
    expect(contaDaFichaParaOContrato({ bankName: "341 - Itaú", bankAgency: "1234-5", bankAccount: "12345-x", bankAccountType: "Poupança" })).toEqual({
      bancoCodigo: "341",
      agencia: "1234",
      agenciaDigito: "5",
      conta: "12345",
      contaDigito: "X",
      tipoConta: "POUPANCA",
    });
  });

  it("sem código no nome, o banco fica nulo", () => {
    expect(contaDaFichaParaOContrato({ bankName: "Banco Exemplo", bankAgency: "0001", bankAccount: null, bankAccountType: null })).toMatchObject({ bancoCodigo: null, agencia: "0001", agenciaDigito: null, conta: null, tipoConta: "CORRENTE" });
  });
});
