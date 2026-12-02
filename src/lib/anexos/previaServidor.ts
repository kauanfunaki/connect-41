// A leitura de Word e Excel para a pré-visualização (02/12/2026,
// funcionalidade-987). Só servidor: abre o arquivo e devolve o texto ou as
// células, nos limites de `LIMITES_DA_LEITURA`. Arquivo que não abre volta
// nulo, e a tela diz que não dá para pré-visualizar, com o baixar.

import ExcelJS from "exceljs";
import { strFromU8, unzipSync } from "fflate";
import { LIMITES_DA_LEITURA, paragrafosDoDocx, textoDaCelula, type LeituraDoAnexo, type TipoDaPrevia } from "./previa";

/** O Word: o `word/document.xml` de dentro do zip, em parágrafos. */
function lerDocx(bytes: Uint8Array): LeituraDoAnexo | null {
  const partes = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = partes["word/document.xml"];
  if (!xml) return null;
  return { tipo: "texto", paragrafos: paragrafosDoDocx(strFromU8(xml)) };
}

async function lerXlsx(bytes: Uint8Array): Promise<LeituraDoAnexo | null> {
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  const abas = livro.worksheets.slice(0, LIMITES_DA_LEITURA.abas).map((aba) => {
    const linhas: string[][] = [];
    const total = Math.min(aba.rowCount, LIMITES_DA_LEITURA.linhas);
    const colunas = Math.min(aba.columnCount, LIMITES_DA_LEITURA.colunas);
    for (let r = 1; r <= total; r++) {
      const linha = aba.getRow(r);
      const celulas: string[] = [];
      for (let c = 1; c <= colunas; c++) celulas.push(textoDaCelula(linha.getCell(c).value));
      linhas.push(celulas);
    }
    // Sem as linhas vazias do fim.
    while (linhas.length && linhas[linhas.length - 1].every((c) => c === "")) linhas.pop();
    return { nome: aba.name, linhas, cortada: aba.rowCount > LIMITES_DA_LEITURA.linhas || aba.columnCount > LIMITES_DA_LEITURA.colunas };
  });
  return { tipo: "tabela", abas };
}

function lerTexto(bytes: Uint8Array): LeituraDoAnexo {
  const texto = new TextDecoder("utf-8").decode(bytes);
  return { tipo: "texto", paragrafos: texto.split(/\r?\n/).slice(0, LIMITES_DA_LEITURA.paragrafos) };
}

export async function leituraDoAnexo(bytes: Uint8Array, tipo: TipoDaPrevia, mime: string): Promise<LeituraDoAnexo | null> {
  try {
    if (tipo === "planilha") return await lerXlsx(bytes);
    if (tipo === "documento") return mime.startsWith("text/") ? lerTexto(bytes) : lerDocx(bytes);
    return null;
  } catch (err) {
    console.error("[previa] não deu para ler o anexo", err);
    return null;
  }
}
