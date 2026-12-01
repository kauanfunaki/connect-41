// O arquivo da importação por planilha (01/12/2026, funcionalidade-860): o
// Excel (.xlsx, a primeira aba) ou o CSV, em tabela de texto.

import ExcelJS from "exceljs";
import { tabelaDoTexto, textoDaCelula, type Tabela } from "./importacaoPorPlanilha";

export const LIMITE_DO_ARQUIVO = 5 * 1024 * 1024;

/** A primeira aba do Excel como tabela de texto; o erro, se o arquivo não abre. */
export async function tabelaDoExcel(bytes: Buffer): Promise<Tabela | string> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    return "Não deu para abrir o Excel: salve como .xlsx ou CSV.";
  }
  const ws = wb.worksheets[0];
  if (!ws) return "A planilha está vazia.";
  const tabela: Tabela = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const valores = Array.isArray(row.values) ? row.values.slice(1) : [];
    tabela.push(Array.from(valores, (v) => textoDaCelula(v)));
  });
  return tabela;
}

/** O arquivo enviado (Excel ou CSV) em tabela; o erro em texto. */
export async function tabelaDoArquivo(nome: string, bytes: Buffer): Promise<Tabela | string> {
  if (bytes.length > LIMITE_DO_ARQUIVO) return "Arquivo acima de 5 MB.";
  const n = nome.toLowerCase();
  if (n.endsWith(".xlsx")) return tabelaDoExcel(bytes);
  if (n.endsWith(".csv") || n.endsWith(".txt")) {
    // CSV do Excel brasileiro costuma vir em Windows-1252: sem UTF-8 válido, lê nele.
    const utf8 = new TextDecoder("utf-8").decode(bytes);
    return tabelaDoTexto(utf8.includes("�") ? new TextDecoder("windows-1252").decode(bytes) : utf8);
  }
  return "Envie um arquivo .xlsx ou .csv.";
}
