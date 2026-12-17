// A leitura dos arquivos no navegador (17/12/2026, FUN-1437): a planilha e, quando
// a nota não está no Connect, os XMLs.

import { extractXmlFiles } from "./archive";
import { missingRequired, parseSheetLines, readProFrotasWorkbook, detectLayout, type PreferredTitles, type ProFrotasSheet, type SheetLayout } from "./sheet";
import type { CancellationEvent, SheetLine, XmlNote } from "./tipos";
import { decodeXml, parseNfeXml } from "./xml";

export type PlanilhaLida = { id: string; file: File; abas: ProFrotasSheet[]; layout: SheetLayout; linhas: SheetLine[]; erro?: string };
export type XmlsLidos = { id: string; file: File; notas: XmlNote[]; eventos: CancellationEvent[]; ilegiveis: number; erro?: string };

// XMLs lidos por vez antes de devolver a vez à tela: 5 mil notas por quinzena não a travam.
const POR_VEZ = 250;
const devolverAVez = () => new Promise((r) => setTimeout(r, 0));
const mensagem = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);

/** As linhas com as colunas escolhidas; vazio enquanto faltar uma obrigatória. */
export function linhasDaPlanilha(abas: ProFrotasSheet[], layout: SheetLayout, nome: string): SheetLine[] {
  return missingRequired(layout.mapping).length > 0 ? [] : parseSheetLines(abas[layout.sheetIndex], layout.headerIndex, layout.mapping, nome);
}

export async function lerPlanilha(file: File, preferidas: PreferredTitles): Promise<PlanilhaLida> {
  const base = { id: crypto.randomUUID(), file };
  try {
    await devolverAVez();
    const abas = readProFrotasWorkbook(await file.arrayBuffer());
    if (!abas.some((a) => a.rows.length > 0)) throw new Error("A planilha está vazia.");
    const layout = detectLayout(abas, preferidas);
    return { ...base, abas, layout, linhas: linhasDaPlanilha(abas, layout, file.name) };
  } catch (e) {
    return { ...base, abas: [], layout: detectLayout([]), linhas: [], erro: mensagem(e, "Não deu para ler a planilha.") };
  }
}

export async function lerXmls(file: File, aoAndar: (lidos: number, total: number) => void): Promise<XmlsLidos> {
  const r: XmlsLidos = { id: crypto.randomUUID(), file, notas: [], eventos: [], ilegiveis: 0 };
  try {
    await devolverAVez();
    const arquivos = extractXmlFiles(new Uint8Array(await file.arrayBuffer()), file.name);
    if (arquivos.length === 0) throw new Error("O ZIP não tem nenhum XML.");
    for (let i = 0; i < arquivos.length; i += POR_VEZ) {
      aoAndar(i, arquivos.length);
      await devolverAVez();
      for (const a of arquivos.slice(i, i + POR_VEZ)) {
        const lido = parseNfeXml(decodeXml(a.bytes), a.name);
        if (lido.kind === "nfe") r.notas.push(lido.note);
        else if (lido.kind === "cancellation") r.eventos.push(lido.event);
        else if (lido.kind === "error") r.ilegiveis++;
      }
    }
    if (r.notas.length === 0 && r.eventos.length === 0) r.erro = "Nenhuma NF-e neste arquivo.";
    return r;
  } catch (e) {
    return { ...r, erro: mensagem(e, "Não deu para ler o arquivo.") };
  }
}

// As colunas trocadas à mão, pelo título, para a próxima planilha (só neste navegador).
const COLUNAS = "connect:pro-frotas:colunas";

export function colunasPreferidas(): PreferredTitles {
  try {
    return JSON.parse(localStorage.getItem(COLUNAS) ?? "{}") as PreferredTitles;
  } catch {
    return {};
  }
}

export function guardarColunas(titulos: PreferredTitles): void {
  try {
    localStorage.setItem(COLUNAS, JSON.stringify(titulos));
  } catch {
    // Navegador sem armazenamento: a escolha vale só para esta planilha.
  }
}
