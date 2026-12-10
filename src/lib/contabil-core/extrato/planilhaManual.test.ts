// Porte de `tests/unit/test_planilha_manual.py` (contabil-core `1042439`).
import ExcelJS from "exceljs";
import { describe, expect, test } from "vitest";
import { texto } from "../motor/decimal";
import { lerPlanilhaManual, modeloDaPlanilhaManual, PlanilhaManualInvalida, textoDoErro } from "./planilhaManual";

const HOJE = "2026-12-08";
type Valor = string | number | Date | null;
const d = (a: number, m: number, dia: number) => new Date(Date.UTC(a, m - 1, dia));

async function xlsx(linhas: Valor[][], cabecalho: string[] | null = ["DATA", "HISTORICO", "VALOR", "SALDO"]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Plan1");
  if (cabecalho) ws.addRow(cabecalho);
  for (const l of linhas) ws.addRow(l);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
const ler = async (linhas: Valor[][], cabecalho?: string[] | null) => lerPlanilhaManual(await xlsx(linhas, cabecalho), "lancamentos.xlsx", HOJE);
async function erros(linhas: Valor[][], cabecalho?: string[] | null): Promise<string[]> {
  try {
    await ler(linhas, cabecalho);
  } catch (e) {
    if (e instanceof PlanilhaManualInvalida) return e.erros.map(textoDoErro);
    throw e;
  }
  throw new Error("a planilha devia ser recusada");
}
const valores = (l: Awaited<ReturnType<typeof ler>>) => l.transacoes.map((t) => texto(t.valor));

describe("planilha manual (porte do original)", () => {
  test("planilha correta vira lançamentos com sinal e saldo conferido", async () => {
    const lida = await ler([
      [d(2026, 1, 2), "PIX RECEBIDO CLIENTE A", 1000, 2000],
      [d(2026, 1, 2), "TARIFA PACOTE", -35.9, 1964.1],
      ["05/01/2026", "PAGTO FORNECEDOR NF 1.234,56 PARCELA 2", "-1.234,56", "729,54"],
    ]);
    expect(valores(lida)).toEqual(["1000.00", "-35.90", "-1234.56"]);
    expect(lida.transacoes.map((t) => t.tipoOfx)).toEqual(["CREDIT", "DEBIT", "DEBIT"]);
    expect(lida.transacoes.map((t) => t.ordem)).toEqual([1, 2, 3]);
    expect([lida.periodoInicio, lida.periodoFim]).toEqual(["2026-01-02", "2026-01-05"]);
    expect(texto(lida.totalEntradas)).toBe("1000.00");
    expect(texto(lida.totalSaidas)).toBe("-1270.46");
    expect(lida.saldoInicial && texto(lida.saldoInicial)).toBe("1000.00");
    expect(lida.saldoFinal && texto(lida.saldoFinal)).toBe("729.54");
    expect(lida.saldoConferido).toBe(true);
    expect(lida.avisos).toEqual([]);
  });

  test("cabeçalho com acento e minúsculas é reconhecido", async () => {
    expect((await ler([[d(2026, 1, 2), "PIX", 10, null]], ["Data", "Histórico", "Valor"])).transacoes).toHaveLength(1);
  });

  test("sem cabeçalho do modelo recusa explicando", async () => {
    expect((await erros([[d(2026, 1, 2), "PIX", 10]], ["Quando", "O quê", "Quanto"]))[0]).toContain("DATA, HISTORICO e VALOR");
  });

  test("recusa tudo e lista cada problema com a linha", async () => {
    const t = (
      await erros([
        [d(2026, 1, 5), "PIX", 100, null],
        ["31/02/2026", "X", 10, null],
        [d(2026, 1, 3), "Y", 10, null],
        [d(2026, 1, 6), null, 0, null],
        [d(2026, 1, 7), "SALDO ANTERIOR", 50, null],
        [d(2027, 1, 7), "Z", "abc", null],
        [d(2026, 1, 8), "W", 10.555, null],
        [d(2026, 1, 9), "V", null, null],
      ])
    ).join("\n");
    expect(t).not.toContain("linha 2");
    for (const esperado of [
      "linha 3, coluna DATA: “31/02/2026” não é uma data válida",
      "linha 4, coluna DATA: 03/01/2026 é anterior à data da linha de cima",
      "linha 5, coluna HISTORICO: histórico não preenchido",
      "linha 5, coluna VALOR: valor zerado",
      "linha 6, coluna HISTORICO: “SALDO ANTERIOR” é linha de saldo",
      "linha 7, coluna DATA: 07/01/2027 é uma data futura",
      "linha 7, coluna VALOR: “abc” não é um valor numérico",
      "linha 8, coluna VALOR: 10.555 tem mais de duas casas decimais",
      "linha 9, coluna VALOR: valor não preenchido",
    ])
      expect(t).toContain(esperado);
  });

  test("saldo que não fecha aponta a linha e a diferença", async () => {
    const m = await erros([
      [d(2026, 1, 5), "PIX", 100, 1100],
      [d(2026, 1, 6), "TED", -50, null],
      [d(2026, 1, 7), "DOC", 30, 1100],
    ]);
    expect(m).toHaveLength(1);
    expect(m[0].startsWith("linha 4, coluna SALDO")).toBe(true);
    expect(m[0]).toContain("R$ 1.080,00");
    expect(m[0]).toContain("R$ 20,00");
  });

  test("sinal trocado é pego pelo saldo", async () => {
    expect((await erros([[d(2026, 1, 5), "PIX", 100, 1100], [d(2026, 1, 6), "TARIFA", 10, 1090]]))[0]).toContain("linha 3, coluna SALDO");
  });

  test("sem saldo importa, mas avisa que nada foi conferido", async () => {
    const lida = await ler([[d(2026, 1, 5), "PIX", 100, null], [d(2026, 1, 6), "TED", -50, null]]);
    expect(lida.saldoConferido).toBe(false);
    expect([lida.saldoInicial, lida.saldoFinal]).toEqual([null, null]);
    expect(lida.avisos.some((a) => a.includes("nada foi conferido"))).toBe(true);
  });

  test("um saldo só não conta como conferido", async () => {
    const lida = await ler([[d(2026, 1, 5), "PIX", 100, 1100], [d(2026, 1, 6), "TED", -50, null]]);
    expect(lida.saldoConferido).toBe(false);
    expect([texto(lida.saldoInicial!), texto(lida.saldoFinal!)]).toEqual(["1000.00", "1050.00"]);
    expect(lida.avisos.some((a) => a.includes("Só uma linha"))).toBe(true);
  });

  test("linhas iguais avisam de digitação dupla, sem recusar", async () => {
    const lida = await ler([[d(2026, 1, 5), "TARIFA DOC", -8, null], [d(2026, 1, 5), "tarifa  doc", -8, null]]);
    expect(lida.transacoes).toHaveLength(2);
    expect(new Set(lida.transacoes.map((t) => t.fitid)).size).toBe(2);
    expect(lida.avisos.some((a) => a.includes("linhas 2, 3"))).toBe(true);
  });

  test("a identidade não depende da posição da linha", async () => {
    const antes = await ler([[d(2026, 1, 5), "PIX A", 100, null], [d(2026, 1, 7), "PIX B", 50, null]]);
    const depois = await ler([[d(2026, 1, 5), "PIX A", 100, null], [d(2026, 1, 6), "PIX NOVO", 10, null], [d(2026, 1, 7), "PIX B", 50, null]]);
    const novas = new Set(depois.transacoes.map((t) => t.fitid));
    expect(antes.transacoes.every((t) => novas.has(t.fitid))).toBe(true);
  });

  test("o ruído de fórmula do Excel não vira casa decimal a mais", async () => {
    expect(valores(await ler([[d(2026, 1, 5), "PIX", 1234.5600000000002, null]]))).toEqual(["1234.56"]);
  });

  test("linhas em branco são ignoradas e a planilha vazia recusa", async () => {
    expect((await ler([[null, null, null, null], [d(2026, 1, 5), "PIX", 1, null], [null, null, null, null]])).transacoes).toHaveLength(1);
    expect(await erros([])).toEqual(["A planilha não tem nenhum lançamento."]);
  });

  test("arquivo que não é planilha recusa", () => {
    expect(() => lerPlanilhaManual(new TextEncoder().encode("%PDF-1.4"), "extrato.pdf", HOJE)).toThrow(PlanilhaManualInvalida);
    expect(() => lerPlanilhaManual(new TextEncoder().encode("lixo"), "lancamentos.xlsx", HOJE)).toThrow(PlanilhaManualInvalida);
  });

  test("CSV no formato brasileiro", () => {
    const conteudo = new TextEncoder().encode("DATA;HISTORICO;VALOR;SALDO\n05/01/2026;PIX;1.000,00;\n");
    expect(valores(lerPlanilhaManual(conteudo, "lancamentos.csv", HOJE))).toEqual(["1000.00"]);
  });

  test("o modelo baixado é lido pelo próprio leitor", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await modeloDaPlanilhaManual()) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Lançamentos", "Instruções"]);
    const ws = wb.getWorksheet("Lançamentos")!;
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual(["DATA", "HISTORICO", "VALOR", "SALDO"]);
    ws.getRow(2).values = [d(2026, 1, 5), "PIX", 100, 1100];
    const saida = new Uint8Array(await wb.xlsx.writeBuffer());
    expect(lerPlanilhaManual(saida, "modelo.xlsx", HOJE).transacoes).toHaveLength(1);
  });
});
