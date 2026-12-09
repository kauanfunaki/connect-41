import { describe, expect, it } from "vitest";
import { documentoDoCadastro, lerCadastroDoOmie, planoDoEspelho, type CadastroDoOmie, type ContraparteExistente } from "./contrapartesDoCadastro";

// BUG-1294 (09/12/2026): o cadastro de clientes e fornecedores do Omie vira
// contraparte da empresa, com o código de lá. Dados de exemplo.

const c = (codigo: string, nome: string, documento: string | null = null): CadastroDoOmie => ({ codigo, nome, fantasia: null, documento });
const e = (id: string, name: string, document: string | null = null, omieCode: string | null = null): ContraparteExistente => ({ id, name, document, omieCode });

describe("lerCadastroDoOmie", () => {
  it("lê o resumido: código, razão social (ou fantasia), fantasia e o documento só com dígitos", () => {
    const lido = lerCadastroDoOmie([
      { codigo_cliente: 9001, razao_social: "FORNECEDOR EXEMPLO ALFA LTDA", nome_fantasia: "Alfa", cnpj_cpf: "11.222.333/0001-81" },
      { codigo_cliente_omie: "9005", razao_social: "", nome_fantasia: "Só Fantasia", cnpj_cpf: "123.456.789-09" },
    ]);
    expect(lido).toEqual([
      { codigo: "9001", nome: "FORNECEDOR EXEMPLO ALFA LTDA", fantasia: "Alfa", documento: "11222333000181" },
      { codigo: "9005", nome: "Só Fantasia", fantasia: null, documento: "12345678909" },
    ]);
  });
  it("sem código ou sem nome não entra; código repetido fica com o primeiro; documento torto vira nulo", () => {
    const lido = lerCadastroDoOmie([
      { razao_social: "SEM CODIGO" },
      { codigo_cliente: 1, razao_social: "" },
      { codigo_cliente: 2, razao_social: "PRIMEIRO", cnpj_cpf: "123" },
      { codigo_cliente: 2, razao_social: "SEGUNDO" },
      null,
    ]);
    expect(lido).toEqual([{ codigo: "2", nome: "PRIMEIRO", fantasia: null, documento: null }]);
    expect(documentoDoCadastro("11.222.333/0001-81")).toBe("11222333000181");
    expect(documentoDoCadastro("")).toBeNull();
  });
});

describe("planoDoEspelho", () => {
  it("o caso do bug: quem só está no cadastro do Omie (sem título) vira contraparte, com o código", () => {
    // Alfa já existia (veio de um título); Delta só está no cadastro do Omie.
    const plano = planoDoEspelho([c("9001", "ALFA", "11222333000181"), c("9004", "DELTA", "44555666000102")], [e("x1", "ALFA", "11222333000181")]);
    expect(plano.criar.map((x) => x.codigo)).toEqual(["9004"]);
    expect(plano.ligar).toEqual([{ id: "x1", omieCode: "9001", documento: null }]);
  });
  it("já ligada pelo código: nada a fazer, mesmo com o nome trocado no Connect", () => {
    const plano = planoDoEspelho([c("9001", "ALFA", "11222333000181")], [e("x1", "Alfa (apelido no Connect)", "11222333000181", "9001")]);
    expect(plano).toEqual({ criar: [], ligar: [], iguais: 1, repetidos: 0 });
  });
  it("pelo nome só quando a contraparte do Connect não tem documento — e ela ganha o do Omie", () => {
    const plano = planoDoEspelho(
      [c("1", "Padaria Exemplo", "11222333000181"), c("2", "Mercado Exemplo", "22333444000190")],
      [e("x1", "PADARIA EXEMPLO"), e("x2", "Mercado Exemplo", "99888777000166")]
    );
    expect(plano.ligar).toEqual([{ id: "x1", omieCode: "1", documento: "11222333000181" }]);
    // Mesmo nome, documento diferente: é outra pessoa.
    expect(plano.criar.map((x) => x.codigo)).toEqual(["2"]);
  });
  it("dois cadastros do Omie com o mesmo CNPJ: o primeiro liga ou cria, o segundo fica de fora (unique)", () => {
    expect(planoDoEspelho([c("1", "A", "11222333000181"), c("2", "A filial", "11222333000181")], []).criar.map((x) => x.codigo)).toEqual(["1"]);
    const comExistente = planoDoEspelho([c("1", "A", "11222333000181"), c("2", "A de novo", "11222333000181")], [e("x1", "A", "11222333000181")]);
    expect(comExistente.ligar).toEqual([{ id: "x1", omieCode: "1", documento: null }]);
    expect(comExistente.repetidos).toBe(1);
  });
  it("contraparte ligada a outro código não é religada pelo documento", () => {
    const plano = planoDoEspelho([c("2", "A", "11222333000181")], [e("x1", "A", "11222333000181", "1")]);
    expect(plano).toEqual({ criar: [], ligar: [], iguais: 0, repetidos: 1 });
  });
  it("sem documento e com o mesmo nome no Omie: uma contraparte só", () => {
    const plano = planoDoEspelho([c("1", "Cliente Balcão"), c("2", "CLIENTE BALCÃO")], []);
    expect(plano.criar.map((x) => x.codigo)).toEqual(["1"]);
    expect(plano.repetidos).toBe(1);
  });
});
