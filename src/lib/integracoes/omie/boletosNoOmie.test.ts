import { describe, expect, it } from "vitest";
import {
  agruparPorConta,
  boletoDaResposta,
  boletoNaConsulta,
  boletoNoMovimento,
  destinatarios,
  linhaDigitavel,
  modulo11DoBoleto,
  mudancaDaLeitura,
  paramDaProrrogacao,
  paramDoCancelarPix,
  paramDoPix,
  pixDaResposta,
  type BoletoEsperandoRemessa,
} from "./boletosNoOmie";
import { codigoDeBarrasSimulado } from "./simuladoDosBoletos";

// As regras puras dos boletos e do PIX pelo Omie (08/12/2026, FUN-1263).

describe("a linha digitável", () => {
  it("é o código de barras de 44 dígitos em outra ordem, com o dígito de cada campo (o exemplo da FEBRABAN)", () => {
    expect(linhaDigitavel("00193373700000001000500940144816060680935031")).toBe("00190.50095 40144.816069 06809.350314 3 37370000000100");
  });

  it("a linha que já vem pronta (47 dígitos) só se formata; outro tamanho é nulo", () => {
    expect(linhaDigitavel("00190500954014481606906809350314337370000000100")).toBe("00190.50095 40144.816069 06809.350314 3 37370000000100");
    expect(linhaDigitavel("123")).toBeNull();
    expect(linhaDigitavel(null)).toBeNull();
  });

  it("o código de barras do Omie simulado confere pelo dígito geral", () => {
    const c = codigoDeBarrasSimulado("28/12/2026", 250000, "106");
    expect(c).toHaveLength(44);
    expect(Number(c[4])).toBe(modulo11DoBoleto(c.slice(0, 4) + c.slice(5)));
    // Banco 999, moeda 9 e o primeiro dígito do campo livre.
    expect(linhaDigitavel(c)).toMatch(/^9999\d\.\d{5} /);
  });
});

describe("as respostas do Omie", () => {
  it("GerarBoleto, ObterBoleto e ProrrogarBoleto: número, nosso número, código de barras, linha e o link (só https)", () => {
    const b = boletoDaResposta({ cCodStatus: "0", cNumBoleto: "123", cNumBancario: "9", cCodBarras: "00193373700000001000500940144816060680935031", dDtEmBol: "08/12/2026", cLinkBoleto: "https://exemplo/b.pdf" });
    expect(b).toEqual({ numero: "123", numeroBancario: "9", codigoBarras: "00193373700000001000500940144816060680935031", linhaDigitavel: "00190.50095 40144.816069 06809.350314 3 37370000000100", emissaoKey: "2026-12-08", link: "https://exemplo/b.pdf" });
    expect(boletoDaResposta({ cCodStatus: "0", cNumBoleto: "1", cLinkBoleto: "javascript:alert(1)" })!.link).toBeNull();
    expect(boletoDaResposta({ cCodStatus: "3", cDesStatus: "erro", cNumBoleto: "1" })).toBeNull();
    expect(boletoDaResposta({ cCodStatus: "0" })).toBeNull();
  });

  it("o boleto no movimento: o campo que não veio não diz nada; o vazio diz que não há", () => {
    expect(boletoNoMovimento({ detalhes: { nCodTitulo: 1 } })).toEqual({ presente: false, numero: null, codigoBarras: null });
    expect(boletoNoMovimento({ detalhes: { cNumBoleto: "" } })).toEqual({ presente: true, numero: null, codigoBarras: null });
    expect(boletoNoMovimento({ detalhes: { cNumBoleto: "77", cCodigoBarras: "0019 3373" } })).toEqual({ presente: true, numero: "77", codigoBarras: "00193373" });
  });

  it("a estrutura boleto do ConsultarContaReceber", () => {
    expect(boletoNaConsulta({ boleto: { cGerado: "S", cNumBoleto: "5", cNumBancario: "6", dDtEmBol: "01/12/2026" } })).toEqual({ gerado: true, numero: "5", numeroBancario: "6", emissaoKey: "2026-12-01" });
    expect(boletoNaConsulta({}).gerado).toBeNull();
  });

  it("o PIX: id, copia e cola, link e a situação", () => {
    expect(pixDaResposta({ nIdPix: 9, cCodIntPix: "C41X", cCopiaCola: "000201", cUrlPix: "https://p", cStatus: "LIQUIDADO" })).toEqual({ id: "9", codigoDeIntegracao: "C41X", copiaCola: "000201", link: "https://p", situacao: "LIQUIDADO" });
    expect(pixDaResposta({ cCodStatus: "1" })).toBeNull();
  });
});

// Medição de 09/12/2026, decisão D3: o boleto que a leitura traz e o Connect
// não gerou nasceu no Omie e já foi na remessa de lá.
describe("o boleto que a leitura traz do Omie", () => {
  const AGORA = new Date("2026-12-09T12:00:00Z");
  const lido = (numero: string | null, codigoBarras: string | null = null) => ({ numero, codigoBarras });
  const noEspelho = (c: { status?: string; number?: string | null; barcode?: string | null; origin?: string }) => ({ status: "GERADO", number: null, barcode: null, origin: "CONNECT", ...c });

  it("o título sem boleto no Connect: entra com origem OMIE e já na remessa, na data da leitura", () => {
    const m = mudancaDaLeitura(null, lido("00000106", "00193373700000001000500940144816060680935031"), AGORA);
    expect(m).toEqual({
      tipo: "criar",
      campos: {
        status: "GERADO",
        number: "00000106",
        barcode: "00193373700000001000500940144816060680935031",
        digitableLine: "00190.50095 40144.816069 06809.350314 3 37370000000100",
        origin: "OMIE",
        remittanceMarkedAt: AGORA,
        remittanceMarkedById: null,
      },
    });
  });

  it("o mesmo boleto não muda nada; o número completado no gerado pelo Connect mantém a remessa como estava", () => {
    expect(mudancaDaLeitura(noEspelho({ number: "77" }), lido("77"), AGORA)).toEqual({ tipo: "nada" });
    expect(mudancaDaLeitura(noEspelho({ number: "77", barcode: "123" }), lido("77", "123"), AGORA)).toEqual({ tipo: "nada" });
    // Gerado pelo Connect sem o número na resposta: a leitura completa, e ele continua esperando a marca.
    expect(mudancaDaLeitura(noEspelho({ number: null }), lido("77"), AGORA)).toEqual({ tipo: "atualizar", campos: { status: "GERADO", number: "77" } });
  });

  it("número novo, ou boleto novo depois do cancelado, nasceu no Omie: origem OMIE, já na remessa, sem o envio e o PDF do de antes", () => {
    const novo = { status: "GERADO", number: "88", origin: "OMIE", remittanceMarkedAt: AGORA, remittanceMarkedById: null, sentAt: null, sentTo: null, sentById: null, pdfUrl: null, pdfUrlExpiresAt: null };
    expect(mudancaDaLeitura(noEspelho({ number: "77" }), lido("88"), AGORA)).toEqual({ tipo: "atualizar", campos: novo });
    expect(mudancaDaLeitura(noEspelho({ status: "CANCELADO", number: "77" }), lido("88"), AGORA)).toEqual({ tipo: "atualizar", campos: novo });
    // Cancelado pelo Connect e o Omie ainda mostra o mesmo número: vale o cancelamento.
    expect(mudancaDaLeitura(noEspelho({ status: "CANCELADO", number: "77" }), lido("77"), AGORA)).toEqual({ tipo: "nada" });
  });

  it("campo vazio: só o boleto que veio da leitura sai; o gerado pelo Connect fica", () => {
    expect(mudancaDaLeitura(noEspelho({ number: "77", origin: "OMIE" }), lido(null), AGORA)).toEqual({ tipo: "cancelar" });
    expect(mudancaDaLeitura(noEspelho({ number: "77", origin: "CONNECT" }), lido(null), AGORA)).toEqual({ tipo: "nada" });
    expect(mudancaDaLeitura(null, lido(null), AGORA)).toEqual({ tipo: "nada" });
  });
});

describe("os parâmetros", () => {
  it("prorrogar com a data do Omie; o PIX com o código do Connect; cancelar o PIX nunca exclui a conta", () => {
    expect(paramDaProrrogacao("555105", "2027-01-10")).toEqual({ nCodTitulo: 555105, dDtVenc: "10/01/2027" });
    expect(paramDoPix("555105", "C41ABC", 123456)).toEqual({ cCodIntPix: "C41ABC", nCodTitulo: 555105, vValor: 1234.56 });
    expect(paramDoCancelarPix({ id: "77", codigoDeIntegracao: "C41ABC" })).toEqual({ nIdPix: 77, lDel: false });
    expect(paramDoCancelarPix({ id: null, codigoDeIntegracao: "C41ABC" })).toEqual({ cCodIntPix: "C41ABC", lDel: false });
  });
});

describe("esperando remessa", () => {
  const b = (cliente: string, conta: BoletoEsperandoRemessa["conta"], venc: string, valor: number): BoletoEsperandoRemessa => ({
    entryId: `${cliente}-${venc}`,
    cliente,
    numero: null,
    numeroBancario: null,
    vencimentoKey: venc,
    valorCentavos: valor,
    emissaoKey: null,
    origem: "CONNECT",
    conta,
  });
  it("por conta corrente (é por conta que o Omie gera a remessa), sem conta no fim, pelo vencimento", () => {
    const itau = { id: "c-2", nome: "Itaú 1234", banco: "341" };
    const bb = { id: "c-1", nome: "Banco do Brasil 99", banco: "001" };
    const g = agruparPorConta([b("Gama", itau, "2026-12-20", 100), b("Alfa", null, "2026-12-10", 50), b("Beta", bb, "2026-12-15", 70), b("Delta", itau, "2026-12-11", 30)]);
    expect(g.map((x) => [x.conta, x.boletos.map((y) => y.cliente), x.totalCentavos])).toEqual([
      ["Banco do Brasil 99", ["Beta"], 70],
      ["Itaú 1234", ["Delta", "Gama"], 130],
      ["Sem conta corrente", ["Alfa"], 50],
    ]);
  });
});

describe("o e-mail", () => {
  it("até cinco endereços, separados por vírgula ou ponto e vírgula, conferidos", () => {
    expect(destinatarios("A@x.com; b@y.com.br, a@x.com")).toEqual({ ok: true, lista: ["a@x.com", "b@y.com.br"] });
    expect(destinatarios("")).toMatchObject({ ok: false });
    expect(destinatarios("sem-arroba")).toMatchObject({ ok: false, erro: "E-mail inválido: sem-arroba" });
    expect(destinatarios("a@a.co b@b.co c@c.co d@d.co e@e.co f@f.co")).toMatchObject({ ok: false });
  });
});
