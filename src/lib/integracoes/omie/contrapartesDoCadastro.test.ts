import { describe, expect, it } from "vitest";
import {
  documentoDoCadastro,
  fiscalDoCadastroDoOmie,
  fiscalParaCompletar,
  lerCadastroDoOmie,
  planoDoEspelho,
  type CadastroDoOmie,
  type ContraparteExistente,
} from "./contrapartesDoCadastro";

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
    expect(plano).toEqual({ criar: [], ligar: [], completar: [], iguais: 1, repetidos: 0 });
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
    expect(plano).toEqual({ criar: [], ligar: [], completar: [], iguais: 0, repetidos: 1 });
  });
  it("sem documento e com o mesmo nome no Omie: uma contraparte só", () => {
    const plano = planoDoEspelho([c("1", "Cliente Balcão"), c("2", "CLIENTE BALCÃO")], []);
    expect(plano.criar.map((x) => x.codigo)).toEqual(["1"]);
    expect(plano.repetidos).toBe(1);
  });
});

// MEL-1295 (09/12/2026): IE, contribuinte e Simples do cadastro do Omie.
describe("fiscalDoCadastroDoOmie", () => {
  const f = (campos: Record<string, string>) => fiscalDoCadastroDoOmie(campos);

  it("IE com contribuinte \"S\" vira 1, com a IE normalizada", () => {
    expect(f({ inscricao_estadual: "110.042.490.114", contribuinte: "S", estado: "SP" })).toEqual({
      dados: { stateRegistration: "110042490114", icmsTaxpayer: "1", simplesNacional: null },
      ieForaDoFormato: false,
    });
  });
  it("IE sem contribuinte também vira 1 (a regra da ficha)", () => {
    expect(f({ inscricao_estadual: "1234567890", estado: "PR" }).dados).toEqual({ stateRegistration: "1234567890", icmsTaxpayer: "1", simplesNacional: null });
  });
  it("\"ISENTO\" vira 2 sem IE; com contribuinte \"N\", 9", () => {
    expect(f({ inscricao_estadual: "ISENTO", contribuinte: "S" }).dados).toEqual({ stateRegistration: null, icmsTaxpayer: "2", simplesNacional: null });
    expect(f({ inscricao_estadual: " isento " }).dados.icmsTaxpayer).toBe("2");
    expect(f({ inscricao_estadual: "ISENTO", contribuinte: "N" }).dados).toEqual({ stateRegistration: null, icmsTaxpayer: "9", simplesNacional: null });
  });
  it("contribuinte \"N\" vira 9, com a IE quando há e sem ela quando não há", () => {
    expect(f({ inscricao_estadual: "12.345.67-8", contribuinte: "N", estado: "RJ" }).dados).toEqual({ stateRegistration: "12345678", icmsTaxpayer: "9", simplesNacional: null });
    expect(f({ contribuinte: "n" }).dados).toEqual({ stateRegistration: null, icmsTaxpayer: "9", simplesNacional: null });
  });
  it("contribuinte \"S\" sem IE fica não informado: o 1 do Connect pede a IE", () => {
    expect(f({ contribuinte: "S" }).dados).toEqual({ stateRegistration: null, icmsTaxpayer: null, simplesNacional: null });
  });
  it("IE fora do formato da UF não vem — nem o 1; o 9 vem sem ela", () => {
    expect(f({ inscricao_estadual: "12345", contribuinte: "S", estado: "SP" })).toEqual({
      dados: { stateRegistration: null, icmsTaxpayer: null, simplesNacional: null },
      ieForaDoFormato: true,
    });
    expect(f({ inscricao_estadual: "12345", contribuinte: "N", estado: "SP" }).dados).toEqual({ stateRegistration: null, icmsTaxpayer: "9", simplesNacional: null });
    expect(f({ inscricao_estadual: "000000000", estado: "SC" }).ieForaDoFormato).toBe(true);
  });
  it("do Simples só vem o \"S\": o \"N\" é o que o Omie grava quando chega vazio", () => {
    expect(f({ optante_simples_nacional: "S" }).dados.simplesNacional).toBe("S");
    expect(f({ optante_simples_nacional: "N" }).dados.simplesNacional).toBeNull();
    expect(f({ optante_simples_nacional: "" }).dados.simplesNacional).toBeNull();
  });
  it("lerCadastroDoOmie leva os dados fiscais do ListarClientes, e só quando há algum", () => {
    const lido = lerCadastroDoOmie([
      { codigo_cliente_omie: 9001, razao_social: "ALFA", cnpj_cpf: "11.222.333/0001-81", estado: "SP", inscricao_estadual: "110042490114", contribuinte: "S", optante_simples_nacional: "S" },
      { codigo_cliente_omie: 9004, razao_social: "DELTA", estado: "SP", inscricao_estadual: "12345", contribuinte: "S" },
      { codigo_cliente_omie: 9005, razao_social: "EPSILON", inscricao_estadual: "", contribuinte: "" },
    ]);
    expect(lido[0]!.fiscal).toEqual({ stateRegistration: "110042490114", icmsTaxpayer: "1", simplesNacional: "S" });
    expect(lido[1]).toEqual({ codigo: "9004", nome: "DELTA", fantasia: null, documento: null, ieForaDoFormato: true });
    expect(lido[2]).toEqual({ codigo: "9005", nome: "EPSILON", fantasia: null, documento: null });
  });
});

describe("o Omie não sobrescreve o que foi digitado no Connect", () => {
  const doOmie = { stateRegistration: "110042490114", icmsTaxpayer: "1", simplesNacional: "S" } as const;
  const vazia = { stateRegistration: null, icmsTaxpayer: null, simplesNacional: null };

  it("ficha vazia: vem tudo", () => {
    expect(fiscalParaCompletar(vazia, doOmie)).toEqual(doOmie);
  });
  it("contribuinte digitado no Connect: a IE do Omie não vem (andam juntos), o Simples vazio vem", () => {
    // "isento" digitado + IE do Omie daria uma ficha que a validação recusa.
    expect(fiscalParaCompletar({ ...vazia, icmsTaxpayer: "2" }, doOmie)).toEqual({ simplesNacional: "S" });
    expect(fiscalParaCompletar({ ...vazia, icmsTaxpayer: "9" }, doOmie)).toEqual({ simplesNacional: "S" });
  });
  it("IE digitada no Connect: nem IE nem contribuinte do Omie", () => {
    expect(fiscalParaCompletar({ ...vazia, stateRegistration: "999999999999", icmsTaxpayer: "1" }, doOmie)).toEqual({ simplesNacional: "S" });
  });
  it("Simples digitado (ou vindo da Receita) fica, mesmo o \"N\"", () => {
    expect(fiscalParaCompletar({ ...vazia, simplesNacional: "N" }, doOmie)).toEqual({ stateRegistration: "110042490114", icmsTaxpayer: "1" });
  });
  it("tudo preenchido, ou nada no Omie: nada a fazer", () => {
    expect(fiscalParaCompletar({ stateRegistration: null, icmsTaxpayer: "9", simplesNacional: "N" }, doOmie)).toBeNull();
    expect(fiscalParaCompletar(vazia, undefined)).toBeNull();
  });

  it("no plano: a já ligada e a que liga agora completam o vazio; a nova nasce com os dados; a digitada não entra", () => {
    const comFiscal = (codigo: string, nome: string, documento: string | null): CadastroDoOmie => ({ ...c(codigo, nome, documento), fiscal: doOmie });
    const plano = planoDoEspelho(
      [comFiscal("1", "LIGADA", "11222333000181"), comFiscal("2", "PELO DOCUMENTO", "22333444000190"), comFiscal("3", "DIGITADA", "33444555000100"), comFiscal("4", "NOVA", "44555666000102")],
      [
        { ...e("x1", "LIGADA", "11222333000181", "1"), ...vazia },
        { ...e("x2", "PELO DOCUMENTO", "22333444000190"), ...vazia, simplesNacional: "N" },
        { ...e("x3", "DIGITADA", "33444555000100", "3"), stateRegistration: "123456789", icmsTaxpayer: "9", simplesNacional: "N" },
      ]
    );
    expect(plano.completar).toEqual([
      { id: "x1", dados: doOmie },
      { id: "x2", dados: { stateRegistration: "110042490114", icmsTaxpayer: "1" } },
    ]);
    expect(plano.criar).toEqual([comFiscal("4", "NOVA", "44555666000102")]);
  });
});
