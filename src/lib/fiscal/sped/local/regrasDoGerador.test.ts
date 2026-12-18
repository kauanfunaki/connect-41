import { describe, expect, it } from "vitest";
import { chaveComoBanco, classificacaoSchema, parametrosSchema, type Classificacao, type DecisaoFiscal, type DocumentoEscriturado } from "./dominio";
import { apurarBase, cfopEfetivo, produtosDaBase, ratearCreditoNasOcorrencias } from "./calculo";
import { documentoDeTeste } from "./fixture";

// As regras do gerador Python (sped_generator) que o Connect passou a seguir em 17/12/2026,
// provadas também pela bateria de paridade do gerador (testes_paridade_connect.py).
const parametros = parametrosSchema.parse({ saldoIcms: "0.00", saldoIpi: "0.00" });
const decisao = (definicao: string | null, tipoItem = "10"): Classificacao => ({ tipoItem, definicao, creditoPisCofins: "", observacao: "" });
const FORNECEDOR = "17122471000175", EMPRESA = "39952818000140";
/** O documento de teste (A1, NCM 40112090, CST 00, ICMS 17.10) com o CFOP e o ICMS trocados. */
function nota(id: string, cfop: string, icms: { cst?: string; base?: string | null; valor?: string | null } = {}, codigo = "A1"): DocumentoEscriturado {
  const d = documentoDeTeste();
  return { ...d, id, itens: d.itens.map(i => ({ ...i, codigo, cfop, icms: { ...i.icms, cst: icms.cst ?? i.icms.cst, base: icms.base === undefined ? i.icms.base : icms.base, valor: icms.valor === undefined ? i.icms.valor : icms.valor } })) };
}
const credito = (valor: string, codigo = "A1"): DecisaoFiscal => ({ tipo: "credito_icms", chave: `${EMPRESA}|2026-09|${FORNECEDOR}|${codigo}`, dados: { valor }, autor: "Fiscal", em: "2026-10-30" });
const classificacao = (codigo: string, c: Classificacao): DecisaoFiscal => ({ tipo: "classificacao", chave: `${FORNECEDOR}|${codigo}`, dados: c, autor: "Fiscal", em: "2026-10-30" });
const linhaIcms = (r: ReturnType<typeof apurarBase>, documentoId: string) => r.linhas.find(l => l.documentoId === documentoId)!;

describe("CFOP de entrada na ordem do cfop_depara.Reclassificador", () => {
  it("movimentação temporária vence a decisão do produto (x908/909/915/916, 554↔555)", () => {
    expect(cfopEfetivo("5915", "84082090", "entrada", "xml", decisao("126"))).toBe("1915");
    expect(cfopEfetivo("6908", "", "entrada", "xml", decisao("556"))).toBe("2908");
    expect(cfopEfetivo("5554", "", "entrada", "xml", null)).toBe("1555");
    expect(cfopEfetivo("5555", "", "entrada", "xml", null)).toBe("1554");
    // CFOP de entrada do "fornecedor" (o recapador que emite a própria entrada) mantém o sufixo.
    expect(cfopEfetivo("2915", "", "entrada", "xml", decisao("126"))).toBe("2915");
  });
  it("bonificação (x910) vence a decisão do produto", () => {
    expect(cfopEfetivo("5910", "40112090", "entrada", "xml", decisao("126"))).toBe("1910");
    expect(cfopEfetivo("6910", "", "entrada", "xml", null)).toBe("2910");
  });
  it("CFOP ambíguo sem desempate por NCM cai na regra do fiscal: com ST 407, senão 126", () => {
    expect(cfopEfetivo("5102", "84213990", "entrada", "xml", null, { cst: "10" })).toBe("1407");
    expect(cfopEfetivo("5102", "84213990", "entrada", "xml", null, { cst: "60" })).toBe("1407");
    expect(cfopEfetivo("6102", "84213990", "entrada", "xml", null, { cst: "500" })).toBe("2407");
    expect(cfopEfetivo("5102", "84213990", "entrada", "xml", null, { cst: "00" })).toBe("1126");
    // O padrão 949 do desempate.json não vale mais: o Python não o usa na geração.
    expect(cfopEfetivo("5949", "84213990", "entrada", "xml", null, { cst: "00" })).toBe("1126");
    // O desempate por NCM continua antes da regra.
    expect(cfopEfetivo("5102", "27101921", "entrada", "xml", null, { cst: "10" })).toBe("1653");
  });
  it("monofásico é 653 quando quem chama sabe (o item do Connect não guarda adRem/qBCMono)", () => {
    expect(cfopEfetivo("5102", "84213990", "entrada", "xml", null, { cst: "61", monofasico: true })).toBe("1653");
  });
  it("CFOP fora do de-para também segue a regra do fiscal, em vez de ficar a decidir", () => {
    expect(cfopEfetivo("5551", "84819090", "entrada", "xml", null, { cst: "40" })).toBe("1126");
    expect(cfopEfetivo("6551", "84819090", "entrada", "xml", null, { cst: "10" })).toBe("2407");
    const r = apurarBase([nota("g7", "5551", { cst: "40", base: null, valor: null })], [], [], parametros, "icms_ipi");
    expect(r.pendencias.some(p => p.includes("CFOP a decidir"))).toBe(false);
    expect(linhaIcms(r, "g7").cfop).toBe("1126");
  });
  it("sem prefixo do emitente (5/6/7) fica a decidir: o Python compararia a UF do município, que o Connect não tem", () => {
    expect(cfopEfetivo("9999", "", "entrada", "xml", decisao("126"))).toBeNull();
  });
});

describe("crédito de ICMS que o gerador zera", () => {
  it("entrada com ST (x407): imposto, base e alíquota zerados, mesmo com crédito decidido", () => {
    const r = apurarBase([nota("st", "5102", { cst: "10" })], [credito("9.00")], [], parametros, "icms_ipi");
    expect(linhaIcms(r, "st")).toMatchObject({ cfop: "1407", imposto: "0.00", base: "0.00", aliquota: "0.00" });
    expect(r.tributos[0].creditos).toBe("0.00");
  });
  it("movimentação temporária: sem crédito, mesmo com crédito decidido", () => {
    const r = apurarBase([nota("mov", "5908")], [credito("5.00")], [], parametros, "icms_ipi");
    expect(linhaIcms(r, "mov")).toMatchObject({ cfop: "1908", imposto: "0.00", base: "0.00", aliquota: "0.00" });
    expect(r.tributos[0].creditos).toBe("0.00");
  });
  it("bonificação sem crédito decidido: zerado; com crédito decidido: vale a decisão", () => {
    const sem = apurarBase([nota("b", "5910")], [classificacao("A1", decisao("126"))], [], parametros, "icms_ipi");
    expect(linhaIcms(sem, "b")).toMatchObject({ cfop: "1910", imposto: "0.00", base: "0.00" });
    const com = apurarBase([nota("b", "5910")], [credito("3.00")], [], parametros, "icms_ipi");
    expect(linhaIcms(com, "b")).toMatchObject({ cfop: "1910", imposto: "3.00", base: "95.00" });
  });
  it("item já sem ICMS e sem base fica com a alíquota como veio", () => {
    const r = apurarBase([nota("z", "5102", { cst: "60", base: null, valor: "0.00" })], [], [], parametros, "icms_ipi");
    expect(linhaIcms(r, "z")).toMatchObject({ cfop: "1407", imposto: "0.00", base: null, aliquota: "18.00" });
  });
});

describe("rateio do crédito decidido entre as ocorrências do mês", () => {
  it("proporcional ao ICMS do XML, resíduo na última (sped_writer._aplicar_creditos_decididos)", () => {
    expect(ratearCreditoNasOcorrencias("20.00", [{ icms: "17.10", valor: "95.00" }, { icms: "9.00", valor: "50.00" }])).toEqual(["13.10", "6.90"]);
    expect(ratearCreditoNasOcorrencias("10.00", [{ icms: "1.00", valor: "1" }, { icms: "1.00", valor: "1" }, { icms: "1.00", valor: "1" }])).toEqual(["3.33", "3.33", "3.34"]);
  });
  it("sem ICMS em nenhuma, pelo valor; sem valor também, em partes iguais", () => {
    expect(ratearCreditoNasOcorrencias("4.00", [{ icms: "0", valor: "30.00" }, { icms: "0.00", valor: "10.00" }])).toEqual(["3.00", "1.00"]);
    expect(ratearCreditoNasOcorrencias("1.00", [{ icms: "0", valor: "0" }, { icms: "0", valor: "0" }])).toEqual(["0.50", "0.50"]);
  });
  it("na apuração, cada ocorrência leva a parte dela e o total fecha com o decidido", () => {
    const outra = nota("doc2", "5102", { base: "50.00", valor: "9.00" });
    const r = apurarBase([documentoDeTeste(), outra], [credito("20.00")], [], parametros, "icms_ipi");
    expect(linhaIcms(r, "doc").imposto).toBe("13.10");
    expect(linhaIcms(r, "doc2").imposto).toBe("6.90");
    expect(r.tributos[0].creditos).toBe("20.00");
  });
});

describe("decisão procurada sem caixa e sem acento, como o banco do gerador", () => {
  it("normaliza a chave só para procurar", () => {
    expect(chaveComoBanco(`${FORNECEDOR}|Pneu Bóm`)).toBe(`${FORNECEDOR}|pneu bom`);
  });
  it("a decisão gravada como 'B2' vale para o item 'b2', na apuração e na lista de produtos", () => {
    const doc = nota("min", "5102", {}, "b2");
    const ds = [classificacao("B2", decisao("556", "07")), credito("4.00", "B2")];
    const r = apurarBase([doc], ds, [], parametros, "icms_ipi");
    expect(linhaIcms(r, "min")).toMatchObject({ cfop: "1556", imposto: "4.00" });
    const [p] = produtosDaBase([doc], ds);
    expect(p).toMatchObject({ chave: `${FORNECEDOR}|b2`, decidido: true, tipoItem: "07", cfop: "1556", creditoDecidido: "4.00" });
  });
});

describe("TIPO_ITEM decidido", () => {
  it("a marca de destinação escolhida é opcional e sobrevive à leitura", () => {
    expect(classificacaoSchema.parse(decisao("126", "99")).tipoItemDecidido).toBeUndefined();
    expect(classificacaoSchema.parse({ ...decisao("126", "99"), tipoItemDecidido: true }).tipoItemDecidido).toBe(true);
  });
});
