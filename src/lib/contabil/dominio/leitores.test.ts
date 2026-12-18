// Os leitores do balancete e do razão da Domínio (FUN-1463), com arquivos fictícios escritos aqui.

import ExcelJS from "exceljs";
import { describe, expect, test } from "vitest";
import { balanceteDasPaginas, ErroDaLeitura, lerBalanceteDaDominio, lerRazaoDaDominio, razaoDasPaginas, soDaCompetencia, type RazaoLido } from "./leitores";
import { chaveDaConta, filtrarContas, saldoComLado } from "./regras";

const texto = (linhas: string[]) => new TextEncoder().encode(linhas.join("\r\n"));

async function xlsx(linhas: (string | number | Date | null)[][]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Plan1");
  for (const l of linhas) {
    const row = ws.addRow(l);
    row.eachCell((c) => {
      if (c.value instanceof Date) c.numFmt = "dd/mm/yyyy";
    });
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const BALANCETE_EM_TEXTO = [
  "BALANCETE",
  "EMPRESA: EMPRESA FICTICIA LTDA",
  "PERIODO: 01/03/2026 A 31/03/2026",
  "CODIGO CLASSIFICACAO DESCRICAO SALDO ANTERIOR DEBITO CREDITO SALDO ATUAL",
  "1 1 ATIVO 1.000,00D 500,00 200,00 1.300,00D",
  "5 1.1.1.01.001 CAIXA GERAL 1.000,00D 500,00 200,00 1.300,00D",
  "7 3.1.1.01.001 RECEITA DE VENDAS 0,00 0,00 500,00 500,00C",
  "TOTAL GERAL 1.000,00D 500,00 700,00 800,00D",
];

describe("balancete", () => {
  test("texto do relatório (PDF): contas, sinal do saldo e a linha de total ignorada", () => {
    const lido = balanceteDasPaginas([BALANCETE_EM_TEXTO.join("\n")])!;
    expect(lido.contas).toEqual([
      { codigo: "1", classificacao: "1", descricao: "ATIVO", saldoAnterior: 100000, debito: 50000, credito: 20000, saldoAtual: 130000 },
      { codigo: "5", classificacao: "1.1.1.01.001", descricao: "CAIXA GERAL", saldoAnterior: 100000, debito: 50000, credito: 20000, saldoAtual: 130000 },
      { codigo: "7", classificacao: "3.1.1.01.001", descricao: "RECEITA DE VENDAS", saldoAnterior: 0, debito: 0, credito: 50000, saldoAtual: -50000 },
    ]);
    expect(lido.ignoradas).toHaveLength(1);
    expect(lido.ignoradas[0].onde).toBe("página 1, linha 8");
    expect(lido.ignoradas[0].motivo).toContain("sem código");
    expect(lido.periodo).toEqual({ inicio: "2026-03-01", fim: "2026-03-31" });
  });

  test("TXT do relatório passa pelo mesmo leitor do PDF", async () => {
    const lido = await lerBalanceteDaDominio("balancete.txt", texto(BALANCETE_EM_TEXTO), "2026-03");
    expect(lido.contas).toHaveLength(3);
  });

  test("CSV com título em cima: acha o cabeçalho e diz por que cada linha ficou de fora", async () => {
    const csv = texto([
      "Empresa: EMPRESA FICTICIA LTDA;;;;;;",
      "Período: 01/03/2026 a 31/03/2026;;;;;;",
      "Código;Classificação;Descrição;Saldo Anterior;Débito;Crédito;Saldo Atual",
      "1;1;ATIVO;1.000,00D;500,00;200,00;1.300,00D",
      "5;1.1.1.01.001;CAIXA GERAL;1.000,00D;500,00;200,00;1.300,00D",
      "7;3.1.1.01.001;RECEITA DE VENDAS;0,00;0,00;500,00;500,00C",
      ";;TOTAL;1.000,00D;500,00;700,00;800,00D",
      "8;3.1.1.01.002;OUTRA RECEITA;abc;0,00;0,00;0,00",
      ";;;;;;",
    ]);
    const lido = await lerBalanceteDaDominio("balancete.csv", csv, "2026-03");
    expect(lido.contas.map((c) => [c.codigo, c.classificacao, c.saldoAtual])).toEqual([
      ["1", "1", 130000],
      ["5", "1.1.1.01.001", 130000],
      ["7", "3.1.1.01.001", -50000],
    ]);
    expect(lido.ignoradas).toEqual([
      { onde: "linha 7", motivo: "sem código nem classificação de conta (título, total ou rodapé)" },
      { onde: "linha 8", motivo: "valor que não é número em “Saldo anterior”: “abc”" },
    ]);
    expect(lido.avisos).toEqual([]);
  });

  test("XLSX com números, crédito negativo e coluna D/C depois do saldo", async () => {
    const bytes = await xlsx([
      ["EMPRESA FICTICIA LTDA"],
      ["Período: 01/01/2026 a 31/03/2026"],
      ["Classificação", "Descrição", "Saldo anterior", null, "Débito", "Crédito", "Saldo atual", null],
      ["1.1.1.01.001", "CAIXA GERAL", 1000, "D", 500.5, 200, 1300.5, "D"],
      ["2.1.1.01.001", "FORNECEDORES", 300, "C", 0, 100, 400, "C"],
      ["3.1.1.01.001", "RECEITA DE VENDAS", 0, null, 0, 500, -500, null],
    ]);
    const lido = await lerBalanceteDaDominio("balancete.xlsx", bytes, "2026-03");
    expect(lido.contas).toEqual([
      { codigo: null, classificacao: "1.1.1.01.001", descricao: "CAIXA GERAL", saldoAnterior: 100000, debito: 50050, credito: 20000, saldoAtual: 130050 },
      { codigo: null, classificacao: "2.1.1.01.001", descricao: "FORNECEDORES", saldoAnterior: -30000, debito: 0, credito: 10000, saldoAtual: -40000 },
      { codigo: null, classificacao: "3.1.1.01.001", descricao: "RECEITA DE VENDAS", saldoAnterior: 0, debito: 0, credito: 50000, saldoAtual: -50000 },
    ]);
    expect(chaveDaConta(lido.contas[0])).toBe("1.1.1.01.001");
  });

  test("período de outro mês é recusado; sem período passa com aviso", async () => {
    const outro = BALANCETE_EM_TEXTO.map((l) => l.replace("01/03/2026 A 31/03/2026", "01/02/2026 A 28/02/2026"));
    await expect(lerBalanceteDaDominio("b.txt", texto(outro), "2026-03")).rejects.toThrow(/01\/02\/2026 a 28\/02\/2026.*03\/2026/);
    const semPeriodo = BALANCETE_EM_TEXTO.filter((l) => !l.startsWith("PERIODO"));
    const lido = await lerBalanceteDaDominio("b.txt", texto(semPeriodo), "2026-03");
    expect(lido.avisos.join(" ")).toContain("não diz o período");
  });

  test("planilha sem cabeçalho e formato não aceito são recusados com o motivo", async () => {
    await expect(lerBalanceteDaDominio("b.csv", texto(["a;b;c", "1;2;3"]), "2026-03")).rejects.toThrow(/cabeçalho do balancete/);
    await expect(lerBalanceteDaDominio("b.docx", texto(["x"]), "2026-03")).rejects.toThrow(ErroDaLeitura);
  });

  test("razão enviado como balancete é recusado", () => {
    expect(() => balanceteDasPaginas([RAZAO_EM_TEXTO.join("\n")])).toThrow(/é um razão/);
  });
});

const RAZAO_EM_TEXTO = [
  "RAZAO",
  "EMPRESA: EMPRESA FICTICIA LTDA",
  "PERIODO: 01/03/2026 A 31/03/2026",
  "DATA LOTE HISTORICO CONTRAPARTIDA DEBITO CREDITO SALDO",
  "CONTA: 5 - 1.1.1.01.001 CAIXA GERAL",
  "SALDO ANTERIOR 1.000,00D",
  "VENDA A VISTA NF 10",
  "05/03/2026 12 7 500,00 1.500,00D",
  "PAGAMENTO FORNECEDOR",
  "10/03/2026 13 9 200,00 1.300,00D",
  "LINHA COM SALDO ERRADO",
  "20/03/2026 15 9 50,00 9.999,00D",
  "LANCAMENTO DE ABRIL",
  "15/04/2026 14 7 100,00 10.099,00D",
  "TOTAL DA CONTA: 600,00 200,00",
  "CONTA: 7 - 3.1.1.01.001 RECEITA DE VENDAS",
  "SALDO ANTERIOR 0,00",
  "VENDA A VISTA NF 10",
  "05/03/2026 12 5 500,00 500,00C",
  "TOTAL DA CONTA: 0,00 500,00",
];

describe("razão", () => {
  test("texto do relatório (PDF/TXT): conta de cada lançamento, débito/crédito pela cadeia de saldo", async () => {
    const lido = await lerRazaoDaDominio("razao.txt", texto(RAZAO_EM_TEXTO), "2026-03");
    expect(lido.lancamentos).toEqual([
      { contaCodigo: "5", data: "2026-03-05", lote: "12", historico: "VENDA A VISTA NF 10", contrapartida: "7", debito: 50000, credito: 0, saldo: 150000 },
      { contaCodigo: "5", data: "2026-03-10", lote: "13", historico: "PAGAMENTO FORNECEDOR", contrapartida: "9", debito: 0, credito: 20000, saldo: 130000 },
      { contaCodigo: "7", data: "2026-03-05", lote: "12", historico: "VENDA A VISTA NF 10", contrapartida: "5", debito: 0, credito: 50000, saldo: -50000 },
    ]);
    expect(lido.ignoradas.map((i) => i.motivo)).toEqual([
      "débito ou crédito não determinado: o saldo da linha não fecha com o anterior",
      "lançamento depois de 03/2026",
    ]);
    expect(lido.ignoradas[0].onde).toBe("página 1, linha 12");
    // A conta com lançamento cortado tem os totais refeitos pelo que ficou.
    expect(lido.contas).toEqual([
      { codigo: "5", classificacao: "1.1.1.01.001", descricao: "CAIXA GERAL", saldoAnterior: 100000, totalDebito: 50000, totalCredito: 20000 },
      { codigo: "7", classificacao: "3.1.1.01.001", descricao: "RECEITA DE VENDAS", saldoAnterior: 0, totalDebito: 0, totalCredito: 50000 },
    ]);
    expect(lido.avisos.some((a) => a.includes("Conta 5"))).toBe(true);
  });

  test("balancete enviado como razão é recusado", () => {
    expect(() => razaoDasPaginas([BALANCETE_EM_TEXTO.join("\n")])).toThrow(/é um balancete/);
  });

  test("XLSX pelo leitor do ConcilPro: blocos Conta:, saldo anterior e sinal do saldo", async () => {
    const d = (dia: number) => new Date(Date.UTC(2026, 2, dia));
    const bytes = await xlsx([
      ["Empresa:", "EMPRESA FICTICIA LTDA"],
      ["Período: 01/03/2026 - 31/03/2026"],
      ["Data", "Lote", "Histórico", "Cta.C.Part.", "Débito", "Crédito", "Saldo"],
      ["Conta:", 5, "1.1.1.01.001", "CAIXA GERAL"],
      [null, null, "Saldo anterior", null, null, null, 1000],
      [d(5), 12, "VENDA A VISTA", 7, 500, null, 1500],
      [d(10), 13, "PAGAMENTO", 9, null, 200, 1300],
      [null, null, "Total da conta", null, 500, 200, null],
      ["Conta:", 7, "3.1.1.01.001", "RECEITA DE VENDAS"],
      [d(5), 12, "VENDA A VISTA", 5, null, 500, -500],
    ]);
    const lido = await lerRazaoDaDominio("razao.xlsx", bytes, "2026-03");
    expect(lido.contas).toEqual([
      { codigo: "5", classificacao: "1.1.1.01.001", descricao: "CAIXA GERAL", saldoAnterior: 100000, totalDebito: 50000, totalCredito: 20000 },
      { codigo: "7", classificacao: "3.1.1.01.001", descricao: "RECEITA DE VENDAS", saldoAnterior: 0, totalDebito: 0, totalCredito: 50000 },
    ]);
    expect(lido.lancamentos.map((l) => [l.contaCodigo, l.data, l.debito, l.credito, l.saldo, l.contrapartida])).toEqual([
      ["5", "2026-03-05", 50000, 0, 150000, "7"],
      ["5", "2026-03-10", 0, 20000, 130000, "9"],
      ["7", "2026-03-05", 0, 50000, -50000, "5"],
    ]);
    expect(lido.periodo).toEqual({ inicio: "2026-03-01", fim: "2026-03-31" });
  });

  test("razão do ano: os lançamentos de antes acertam o saldo anterior do mês", () => {
    const lido: RazaoLido = {
      contas: [{ codigo: "5", classificacao: null, descricao: "CAIXA", saldoAnterior: 0, totalDebito: 900, totalCredito: 0 }],
      lancamentos: [
        { contaCodigo: "5", data: "2026-01-10", lote: null, historico: "A", contrapartida: null, debito: 400, credito: 0, saldo: 400 },
        { contaCodigo: "5", data: "2026-02-10", lote: null, historico: "B", contrapartida: null, debito: 300, credito: 0, saldo: 700 },
        { contaCodigo: "5", data: "2026-03-10", lote: null, historico: "C", contrapartida: null, debito: 200, credito: 0, saldo: 900 },
      ],
      ignoradas: [],
      avisos: [],
      periodo: { inicio: "2026-01-01", fim: "2026-03-31" },
    };
    const doMes = soDaCompetencia(lido, "2026-03");
    expect(doMes.lancamentos).toHaveLength(1);
    expect(doMes.contas[0]).toMatchObject({ saldoAnterior: 700, totalDebito: 200, totalCredito: 0 });
    expect(doMes.avisos[0]).toContain("2 lançamentos de antes de 03/2026");
  });
});

describe("regras da tela", () => {
  test("saldo com o lado da Domínio e busca sem acento", () => {
    expect(saldoComLado(130050)).toBe("1.300,50 D");
    expect(saldoComLado(-50000)).toBe("500,00 C");
    expect(saldoComLado(0)).toBe("0,00");
    const contas = [
      { codigo: "5", classificacao: "1.1.1.01.001", descricao: "Caixa geral" },
      { codigo: "7", classificacao: "3.1.1.01.001", descricao: "Receita de vendas à vista" },
    ];
    expect(filtrarContas(contas, "VISTA").map((c) => c.codigo)).toEqual(["7"]);
    expect(filtrarContas(contas, "1.1.1").map((c) => c.codigo)).toEqual(["5"]);
    expect(filtrarContas(contas, "à vista").map((c) => c.codigo)).toEqual(["7"]);
    expect(filtrarContas(contas, "")).toHaveLength(2);
  });
});
