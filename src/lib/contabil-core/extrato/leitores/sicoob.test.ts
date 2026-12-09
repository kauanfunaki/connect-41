import { describe, expect, test } from "vitest";
import { decimal, texto, type Dec } from "../../motor/decimal";
import { validarBlocos } from "../leitura";
import { sicoob } from "./sicoob";

// Os casos de `test_extrato_bancos_texto.py` do Contábil Core em `e87c532` (03/12/2026): o extrato de
// fev/2026 da PJSOUZA TRANSPORTES sai em ordem CRESCENTE, com as colunas do layout antigo, e o rodapé
// `RESUMO` traz linhas `(+) …` que colavam no último histórico. Dados fabricados.
const CRESCENTE = [
  "PERÍODO: 01/02/2026 - 28/02/2026",
  "DATA HISTÓRICO VALOR",
  "30/01 SALDO ANTERIOR 354,19C",
  "30/01 SALDO BLOQ.ANTERIOR 0,00*",
  "02/02 PIX EMIT.OUTRA IF 200,00D",
  "Pagamento Pix",
  "***.111.111-**",
  "DOC.: Pix",
  "02/02 PIX RECEB.OUTRA IF 1.000,00C",
  "Recebimento Pix",
  "EXEMPLO LTDA",
  "11.111.111 0001-11",
  "DOC.: Pix",
  "02/02 SALDO DO DIA 1.154,19C",
  "03/02 DEB PACOTE SERVIÇOS 4,19D",
  "DOC.: 129",
  "03/02 PIX EMIT.OUTRA IF 150,00D",
  "Pagamento Pix",
  "22.222.222 0001-22",
  "DOC.: Pix",
  "03/02 SALDO DO DIA 1.000,00C",
  "RESUMO",
  "(+) SALDO EM CONTA: 1.000,00C",
  "(+) CHEQUE ESPECIAL CONTRATADO: 0,00C",
  "(=) SALDO DISPONÍVEL: 1.000,00C",
];

const t = (d: Dec | null) => (d === null ? null : texto(d));
const extrair = (linhas: string[]) => sicoob.extrair!(linhas, 2026);

describe("Sicoob em ordem crescente", () => {
  test("a ordem vem das datas: extrato crescente não é invertido", () => {
    const [bloco] = extrair(CRESCENTE);
    expect(bloco.transacoes.map((x) => texto(x.valor))).toEqual(["-200.00", "1000.00", "-4.19", "-150.00"]);
  });

  test("o saldo do dia fica no último lançamento do dia", () => {
    const [bloco] = extrair(CRESCENTE);
    expect(bloco.transacoes.map((x) => t(x.saldoApos))).toEqual([null, "1154.19", null, "1000.00"]);
    expect(t(bloco.saldoAnterior)).toBe("354.19");
  });

  test("a cadeia de saldos fecha", () => {
    expect(validarBlocos(extrair(CRESCENTE), decimal("0.05") as Dec)).toBe(true);
  });

  test("o rodapé RESUMO não cola no último histórico", () => {
    const [bloco] = extrair(CRESCENTE);
    expect(bloco.transacoes[bloco.transacoes.length - 1].historico).toBe("PIX EMIT.OUTRA IF Pagamento Pix 22.222.222 0001-22 DOC.: Pix");
  });

  test("o layout decrescente de sempre continua invertido", () => {
    const decrescente = [
      "PERÍODO: 01/02/2026 - 28/02/2026",
      "DATA HISTÓRICO VALOR",
      "03/02 SALDO DO DIA 1.000,00C",
      "03/02 PIX EMIT.OUTRA IF 150,00D",
      "02/02 PIX RECEB.OUTRA IF 1.150,00C",
      "01/02 SALDO ANTERIOR 0,00C",
    ];
    const [bloco] = extrair(decrescente);
    expect(bloco.transacoes.map((x) => x.data)).toEqual(["2026-02-02", "2026-02-03"]);
  });
});
