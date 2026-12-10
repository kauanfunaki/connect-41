// O que o Connect acrescentou em volta do motor do BPO (09/12/2026): a conta da consulta e a planilha.
import ExcelJS from "exceljs";
import { describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { mesmaConta } = await import("../servidor/extratoSispag");
const { lerPastas } = await import("./planilha");
const { parseSispagReport } = await import("./sispagReport");

describe("Extrato × SISPAG no Connect", () => {
  test("a conta da consulta tolera dígito e zeros à esquerda (`_mesma_conta`)", () => {
    expect(mesmaConta("7285 / 12287-0", { agencia: "7285", numero: "12287" })).toBe(true);
    expect(mesmaConta("agência 8488 conta 00164289", { agencia: "8488", numero: "16428" })).toBe(true);
    expect(mesmaConta("7285 / 99999-0", { agencia: "7285", numero: "12287" })).toBe(false);
    expect(mesmaConta("", { agencia: "7285", numero: "12287" })).toBe(true);
  });

  test("a consulta em .xlsx é lida pelo leitor do Contábil Core no formato do BPO (data vira serial)", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Consulta");
    ws.addRow(["Favorecido", "CPF/CNPJ", "Tipo de pagamento", "Referência", "Data do pagamento", "Valor (R$)", "Status"]);
    ws.addRow(["ALFA TECH LTDA", "11.444.777/0001-61", "Fornecedores", "NF 10", new Date(Date.UTC(2025, 2, 5)), 150.5, "Efetuado"]);
    ws.addRow(["Total:", null, null, null, null, 150.5, null]);
    const sheets = lerPastas(new Uint8Array(await wb.xlsx.writeBuffer()));
    expect(typeof sheets[0].rows[1][4]).toBe("number");
    const r = parseSispagReport(sheets, "consulta.xlsx");
    expect(r.payments.map((p) => [p.date, p.amount, p.done, p.family])).toEqual([["2025-03-05", 150.5, true, "supplier"]]);
  });
});
