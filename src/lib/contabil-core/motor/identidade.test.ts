import { describe, expect, test } from "vitest";
import { bancoCanonico, conferirIdentidade, contaAposAgencia, identidadeDoOfx, numero, type ContaCadastrada } from "./identidade";
import { ehLinhaDeSaldo } from "./valorConfiavel";

const OFX = (bloco: string) => `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>${bloco}<BANKTRANLIST></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const conta = { bancoSigla: "SICOOB", agencia: "1234", numero: "98765", digito: "4" };

// Os casos abaixo são os de `tests/unit/test_extrato_identidade.py` do Contábil Core depois de
// `d269615` (Sicredi, 25/11/2026) e `0b29725` (Itaú, 07/12/2026). Números fabricados.
const itau = (kw: Partial<ContaCadastrada> = {}): ContaCadastrada => ({ bancoSigla: "ITAU", agencia: "7285", numero: "12287", digito: "0", ...kw });
const sicredi = (kw: Partial<ContaCadastrada> = {}): ContaCadastrada => ({ bancoSigla: "SICREDI", agencia: "0812", numero: "45678", digito: "9", ...kw });
const ofx = (banco = "341", ag = "7285", c = "0012287-0") => identidadeDoOfx(`<OFX><BANKACCTFROM><BANKID>${banco}<BRANCHID>${ag}<ACCTID>${c}</BANKACCTFROM><BANKTRANLIST>`);
const ofxSemAgencia = (c: string, banco = "748") => identidadeDoOfx(`<OFX><BANKACCTFROM><BANKID>${banco}<ACCTID>${c}</BANKACCTFROM><BANKTRANLIST>`);

describe("identidade do extrato OFX", () => {
  test("banco por código ou sigla, com ou sem acento", () => {
    expect(bancoCanonico("0756")).toBe("sicoob");
    expect(bancoCanonico("Itaú")).toBe("itau");
    expect(bancoCanonico("341")).toBe("itau");
    expect(bancoCanonico("Banco Desconhecido")).toBe("BANCO DESCONHECIDO");
  });

  test("número sem zeros à esquerda, pontuação e com X de dígito", () => {
    expect(numero("0001.234-x")).toBe("1234X");
    expect(numero("")).toBe("0");
  });

  test("lê BANKID, BRANCHID e ACCTID e acusa mais de uma conta", () => {
    expect(identidadeDoOfx(OFX("<BANKACCTFROM><BANKID>0756<BRANCHID>1234<ACCTID>98765-4</BANKACCTFROM>"))).toEqual({
      banco: "0756",
      agencia: "1234",
      conta: "98765-4",
      multiplasContas: false,
    });
    const dois = "<BANKACCTFROM><BANKID>1<ACCTID>2</BANKACCTFROM><BANKACCTFROM><BANKID>1<ACCTID>3</BANKACCTFROM>";
    expect(identidadeDoOfx(OFX(dois)).multiplasContas).toBe(true);
    expect(identidadeDoOfx("sem cabeçalho de conta")).toEqual({ banco: null, agencia: null, conta: null, multiplasContas: false });
  });

  test("tudo confere: COMPATIVEL; conta com dígito colado também", () => {
    expect(conferirIdentidade({ banco: "756", agencia: "1234", conta: "98765-4", multiplasContas: false }, conta).estado).toBe("COMPATIVEL");
    expect(conferirIdentidade({ banco: "756", agencia: "1234", conta: "987654", multiplasContas: false }, conta).estado).toBe("COMPATIVEL");
  });

  test("sem dígito, mas banco e agência conferem: duas confirmações bastam", () => {
    expect(conferirIdentidade(ofx("341", "7285", "12287"), itau()).estado).toBe("COMPATIVEL");
    expect(conferirIdentidade(ofx("341", "7285", "122870"), itau()).estado).toBe("COMPATIVEL");
  });

  test("só o número da conta conferindo pede confirmação, dizendo o que faltou", () => {
    const r = conferirIdentidade(identidadeDoOfx("<OFX><BANKACCTFROM><ACCTID>12287</BANKACCTFROM><BANKTRANLIST>"), itau());
    expect(r.estado).toBe("CONFIRMAR");
    expect(r.mensagens[0]).toContain("banco");
    expect(r.mensagens[0]).toContain("agência");
  });

  test("arquivo que não diz o banco, com agência e dígito conferindo, segue direto", () => {
    expect(conferirIdentidade({ banco: null, agencia: "1234", conta: "98765-4", multiplasContas: false }, conta).estado).toBe("COMPATIVEL");
  });

  test("recusa só quando o arquivo prova que é outra conta: outro banco conhecido ou número sem relação", () => {
    const outroBanco = conferirIdentidade(ofx("237"), itau());
    expect(outroBanco.estado).toBe("DIVERGENTE");
    expect(outroBanco.mensagens).toEqual(["Banco do arquivo: 237; cadastrado: ITAU."]);
    const outraConta = conferirIdentidade(ofx("341", "7285", "88888-0"), itau());
    expect(outraConta.estado).toBe("DIVERGENTE");
    expect(outraConta.mensagens).toEqual(["Conta do arquivo: 88888-0; cadastrada: 12287-0."]);
  });

  test("conta batendo com agência ou dígito diferentes pede confirmação, com o motivo", () => {
    const agencia = conferirIdentidade(ofx("341", "1234"), itau());
    expect(agencia.estado).toBe("CONFIRMAR");
    expect(agencia.mensagens.join(" ")).toContain("agência do arquivo (1234)");
    const digito = conferirIdentidade(ofx("341", "7285", "12287-9"), itau());
    expect(digito.estado).toBe("CONFIRMAR");
    expect(digito.mensagens.join(" ")).toContain("dígito");
  });

  test("banco que o sistema não conhece pede confirmação em vez de recusar", () => {
    expect(conferirIdentidade(ofx("999"), itau()).estado).toBe("CONFIRMAR");
  });

  test("mais de uma conta no arquivo é recusado", () => {
    expect(conferirIdentidade({ ...ofx(), multiplasContas: true }, itau()).estado).toBe("DIVERGENTE");
  });
});

describe("agência dentro do número da conta (Sicredi e Itaú)", () => {
  test("Sicredi: cooperativa, zeros e conta no ACCTID", () => {
    const r = conferirIdentidade(ofxSemAgencia("8120000000456789"), sicredi());
    expect(r.estado).toBe("COMPATIVEL");
    // A identidade mostrada continua a do arquivo, sem reescrita.
    expect(r.identidade.conta).toBe("8120000000456789");
    expect(conferirIdentidade(ofxSemAgencia("812456789"), sicredi()).estado).toBe("COMPATIVEL");
  });

  test("Sicredi: com BRANCHID também vale", () => {
    const id = identidadeDoOfx("<OFX><BANKACCTFROM><BANKID>748<BRANCHID>0812<ACCTID>8120000000456789</BANKACCTFROM><BANKTRANLIST>");
    expect(conferirIdentidade(id, sicredi()).estado).toBe("COMPATIVEL");
  });

  test.each(["8120000000999999", "812999999"])("Sicredi de outra conta continua DIVERGENTE: %s", (acctid) => {
    expect(conferirIdentidade(ofxSemAgencia(acctid), sicredi()).estado).toBe("DIVERGENTE");
  });

  test.each(["8120000000456781", "9990000000456789", "812456781"])("Sicredi parecido com a conta pede confirmação: %s", (acctid) => {
    const r = conferirIdentidade(ofxSemAgencia(acctid), sicredi());
    expect(r.estado).toBe("CONFIRMAR");
    expect(r.mensagens.length).toBeGreaterThan(0);
  });

  test("Itaú: agência, conta e dígito colados (o chamado de 07/12/2026)", () => {
    const r = conferirIdentidade(ofxSemAgencia("7285122870", "0341"), itau());
    expect(r.estado).toBe("COMPATIVEL");
    expect(r.identidade.conta).toBe("7285122870");
    // O caso medido: agência 8488, conta 16428-9 vinha como 8488164289.
    expect(conferirIdentidade(ofxSemAgencia("8488164289", "0341"), itau({ agencia: "8488", numero: "16428", digito: "9" })).estado).toBe("COMPATIVEL");
  });

  test("Itaú colado sem dígito cadastrado pede confirmação", () => {
    expect(conferirIdentidade(ofxSemAgencia("7285122870", "0341"), itau({ numero: "12287", digito: null })).estado).toBe("CONFIRMAR");
  });

  test.each(["7285999990", "1111888880"])("Itaú colado de outra conta continua DIVERGENTE: %s", (acctid) => {
    expect(conferirIdentidade(ofxSemAgencia(acctid, "0341"), itau()).estado).toBe("DIVERGENTE");
  });

  test.each(["7285122879", "9999122870"])("Itaú colado parecido com a conta pede confirmação: %s", (acctid) => {
    expect(conferirIdentidade(ofxSemAgencia(acctid, "0341"), itau()).estado).toBe("CONFIRMAR");
  });

  test("agência curta não é recortada sem zeros, e conta que começa com a agência não vira outra", () => {
    expect(contaAposAgencia("512345", "5")).toBeNull();
    expect(conferirIdentidade(ofxSemAgencia("512345"), sicredi({ agencia: "5", numero: "1234", digito: "5" })).estado).toBe("CONFIRMAR");
    expect(conferirIdentidade(ofxSemAgencia("405678"), sicredi({ agencia: "4", numero: "40567", digito: "8" })).estado).toBe("COMPATIVEL");
  });
});

describe("linhas de saldo", () => {
  test.each(["SALDO PARCIAL", "SALDO ANTERIOR", "Saldo do dia", "SALDO APLIC AUT MAIS", "SALDO APLIC. AUT.", "SALDO TOTAL DISPONIVEL DIA", "SALDO EM C/C", "saldo aplicação automática"])(
    "%s não é lançamento",
    (h) => expect(ehLinhaDeSaldo(h)).toBe(true),
  );

  test.each(["SALDO DEVEDOR LIQUIDADO", "RES APLIC AUT MAIS", "TARIFA SALDO PARCIAL", "", null])("%s continua lançamento", (h) => {
    expect(ehLinhaDeSaldo(h)).toBe(false);
  });
});
