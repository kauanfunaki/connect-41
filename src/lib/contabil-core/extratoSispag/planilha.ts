// A planilha no formato que os leitores do Concilia BPO esperam (`ProFrotasSheet`, que lá vinha do SheetJS com
// `raw: true` e `cellDates: false`): as linhas com os valores crus, número como número e data como o serial do
// Excel. Aqui quem lê o arquivo é o leitor de planilhas do Contábil Core (o porte do openpyxl e do xlrd), e as
// células são convertidas para esse formato (09/12/2026).

import { lerPlanilhasExcel, type LimitesDaPlanilha, type PlanilhaExcel } from "../planilha/excel";
import type { Celula } from "../planilha/celula";

export interface ProFrotasSheet {
  sheetName: string;
  rows: unknown[][];
  /** A linha do Excel da primeira linha de `rows` (para dizer "linha 12" como o arquivo mostra). */
  firstRow: number;
  firstCol: number;
}

/** Dias de 30/12/1899 até a data: o serial do Excel (sistema 1900), com a fração do dia. */
function serialDoExcel(datahora: string): number | string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?/.exec(datahora);
  if (!m) return datahora;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  return (ms - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function valorCru(c: Celula): unknown {
  if (c === null || c === "") return null;
  if (typeof c === "string") return c;
  if (c.tipo === "int") return Number(c.valor);
  if (c.tipo === "float") return c.valor;
  if (c.tipo === "bool") return c.valor;
  if (c.tipo === "datahora") return serialDoExcel(c.valor);
  return c.valor;
}

/** As abas do arquivo (.xlsx ou .xls, pela assinatura). Lança `Error` com a frase para a tela. */
export function lerPastas(bytes: Uint8Array, limites?: LimitesDaPlanilha): ProFrotasSheet[] {
  const nome = bytes[0] === 0x50 && bytes[1] === 0x4b ? "planilha.xlsx" : "planilha.xls";
  let folhas: PlanilhaExcel[];
  try {
    folhas = lerPlanilhasExcel(bytes, nome, limites);
  } catch (e) {
    throw new Error(e instanceof Error && e.message ? e.message : "Não foi possível ler a planilha. Verifique se o arquivo está corrompido.");
  }
  return folhas.map((f) => ({ sheetName: f.nome, rows: f.linhas.map((l) => l.map(valorCru)), firstRow: 1, firstCol: 0 }));
}

/** "A", "B", …, "AA": a letra da coluna (o `columnLetter` do BPO). */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
