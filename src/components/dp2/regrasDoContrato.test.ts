import { describe, expect, it } from "vitest";
import { geraMatricula, pedeTermino, proximaMatricula, resumoDaConta, resumoDasFixas, resumoDosDependentes, rotuloDoSalario, temTipoDeSalario, tipoDeContratoDaCategoria } from "./regrasDoContrato";

describe("regras do contrato (K2)", () => {
  it("o rótulo do salário muda com a categoria e o tipo", () => {
    expect(rotuloDoSalario("101", "MENSAL")).toBe("Salário");
    expect(rotuloDoSalario("101", "HORISTA")).toBe("Valor da hora");
    expect(rotuloDoSalario("101", "HORA_AULA")).toBe("Valor da hora-aula");
    expect(rotuloDoSalario("723", "MENSAL")).toBe("Pró-labore");
    expect(rotuloDoSalario("901", "MENSAL")).toBe("Bolsa");
    expect(rotuloDoSalario("111", "MENSAL")).toBe("Valor da hora");
  });

  it("o tipo some no sócio e no autônomo; a matrícula também", () => {
    expect(temTipoDeSalario("101")).toBe(true);
    expect(temTipoDeSalario("901")).toBe(true);
    expect(temTipoDeSalario("723")).toBe(false);
    expect(temTipoDeSalario("701")).toBe(false);
    expect(geraMatricula("723")).toBe(false);
    expect(geraMatricula("103")).toBe(true);
  });

  it("o tipo de contrato vem da categoria, e o término só no prazo determinado", () => {
    expect(tipoDeContratoDaCategoria("105")).toBe("2");
    expect(tipoDeContratoDaCategoria("101")).toBe("1");
    expect(pedeTermino("2")).toBe(true);
    expect(pedeTermino("3")).toBe(true);
    expect(pedeTermino("1")).toBe(false);
  });

  it("a matrícula segue a maior numérica da empresa, com os zeros", () => {
    expect(proximaMatricula([])).toBe("000001");
    expect(proximaMatricula(["000123", "77", null, "A12"])).toBe("000124");
    expect(proximaMatricula(["12345678"])).toBe("12345679");
  });

  it("os resumos em leitura", () => {
    expect(resumoDaConta({ bancoCodigo: "341", agencia: "1234", agenciaDigito: "5", conta: "12345", contaDigito: "6" }, "ITAU UNIBANCO")).toBe("Itau Unibanco · ag. 1234-5 · cc 12345-6");
    expect(resumoDaConta({ bancoCodigo: null, agencia: null, agenciaDigito: null, conta: null, contaDigito: null })).toBeNull();
    expect(resumoDasFixas(["VR", "VA"])).toBe("2 rubricas fixas: VR · VA");
    expect(resumoDasFixas([])).toBe("Nenhuma rubrica fixa");
    expect(resumoDosDependentes({ dependentesIrrf: 2, filhosSalarioFamilia: 1 })).toBe("2 no IRRF · 1 no salário-família");
  });
});
