// As linhas de uma planilha enviada ao Contábil (.xlsx ou .csv), como texto.
// Saiu de `sped-contabil/actions.ts` (18/12/2026, MIG-1085) para o envio do
// relatório de entradas e dos históricos da Domínio usarem a mesma leitura do
// plano de contas e das regras.

import "server-only";
import ExcelJS from "exceljs";
import { parseCsv } from "@/lib/csv";

export async function linhasDaPlanilha(arquivo: File): Promise<string[][]> {
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  if (/\.csv$|\.txt$/i.test(arquivo.name)) {
    // A Domínio exporta em Windows-1252; UTF-8 inválido cai para Latin-1.
    const utf8 = bytes.toString("utf8");
    const { headers, rows } = parseCsv(utf8.includes("�") ? bytes.toString("latin1") : utf8);
    return [headers, ...rows];
  }
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(bytes as unknown as ArrayBuffer);
  const aba = livro.worksheets[0];
  const linhas: string[][] = [];
  aba?.eachRow({ includeEmpty: false }, (linha) => {
    linhas.push((linha.values as unknown[]).slice(1).map((v) => {
      if (v === null || v === undefined) return "";
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === "object" && "result" in (v as object)) return String((v as { result: unknown }).result ?? "");
      if (typeof v === "object" && "richText" in (v as object)) return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
      return String(v);
    }));
  });
  return linhas;
}
