// Relatório em PDF montado de blocos (07/12/2026, funcionalidade-748): título,
// linhas de texto, tabelas com cabeçalho repetido na quebra de página e pares
// "rótulo: valor". Usado pelos relatórios da folha, pela relação de
// empregados, pela ficha cadastral e pelo informe de rendimentos.
//
// Puro, sem banco (o PDF sai em memória).

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type ColunaDoPdf = { titulo: string; peso: number; direita?: boolean };
export type CelulaDoPdf = string | number | null | undefined;
export type LinhaDoPdf = { celulas: CelulaDoPdf[]; negrito?: boolean };

export type BlocoDoPdf =
  | { tipo: "titulo"; texto: string }
  | { tipo: "texto"; texto: string; cinza?: boolean; negrito?: boolean }
  | { tipo: "tabela"; colunas: ColunaDoPdf[]; linhas: LinhaDoPdf[] }
  | { tipo: "pares"; pares: [string, CelulaDoPdf][] }
  | { tipo: "espaco" }
  | { tipo: "quebra" };

const NUM = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * pdf-lib com as fontes padrão só escreve WinAnsi: troca aspas e travessões
 * curvos e tira o resto fora do ASCII visível (0x20–0x7E) e do Latin-1
 * visível (0xA0–0xFF). Os PDFs do DP tinham cópias com um espaço comum no
 * lugar do 0xA0, e a faixa virava 0x20–0xFF: os controles 0x7F–0x9F passavam
 * e a Helvetica não os desenha (CodeQL, MEL-1270).
 */
export const soWinAnsi = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
/** O texto das tabelas: o `soWinAnsi`, com o ponto do meio virando hífen. */
export const textoDoPdf = (t: string) => soWinAnsi(t.replace(/·/g, "-"));
const celula = (v: CelulaDoPdf) => (v == null ? "" : typeof v === "number" ? NUM.format(v) : v);

export async function pdfDeBlocos(blocos: readonly BlocoDoPdf[], opcoes: { paisagem?: boolean; rodape?: string } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = rgb(0.08, 0.1, 0.16);
  const cinza = rgb(0.45, 0.47, 0.52);
  const [largura, altura] = opcoes.paisagem ? [841.89, 595.28] : [595.28, 841.89];
  const m = 32;
  const util = largura - 2 * m;
  let page: PDFPage = pdf.addPage([largura, altura]);
  let y = altura - m;

  const escrever = (t: string, x: number, fonte: PDFFont, tam: number, c = cor) => page.drawText(textoDoPdf(t), { x, y, size: tam, font: fonte, color: c });
  const cortar = (t: string, fonte: PDFFont, tam: number, max: number) => {
    let s = textoDoPdf(t);
    if (fonte.widthOfTextAtSize(s, tam) <= max) return s;
    while (s.length > 1 && fonte.widthOfTextAtSize(`${s}.`, tam) > max) s = s.slice(0, -1);
    return `${s}.`;
  };
  const quebrarLinhas = (t: string, fonte: PDFFont, tam: number, max: number) => {
    const saida: string[] = [];
    let atual = "";
    for (const palavra of textoDoPdf(t).split(/\s+/)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(tentativa, tam) > max && atual) {
        saida.push(atual);
        atual = palavra;
      } else atual = tentativa;
    }
    if (atual) saida.push(atual);
    return saida;
  };
  const novaPagina = () => {
    page = pdf.addPage([largura, altura]);
    y = altura - m;
  };
  const cabe = (h: number) => {
    if (y - h < m + 14) {
      novaPagina();
      return false;
    }
    return true;
  };

  for (const b of blocos) {
    if (b.tipo === "quebra") {
      novaPagina();
    } else if (b.tipo === "espaco") {
      y -= 8;
    } else if (b.tipo === "titulo") {
      cabe(18);
      escrever(b.texto, m, negrito, 11);
      y -= 16;
    } else if (b.tipo === "texto") {
      for (const l of quebrarLinhas(b.texto, b.negrito ? negrito : normal, 8, util)) {
        cabe(11);
        escrever(l, m, b.negrito ? negrito : normal, 8, b.cinza ? cinza : cor);
        y -= 11;
      }
    } else if (b.tipo === "pares") {
      const xValor = m + Math.min(290, util * 0.5);
      for (const [rotulo, valor] of b.pares) {
        cabe(11);
        escrever(cortar(rotulo, normal, 8, xValor - m - 6), m, normal, 8, cinza);
        const v = celula(valor);
        if (typeof valor === "number") {
          const largo = 120;
          page.drawText(textoDoPdf(v), { x: xValor + largo - negrito.widthOfTextAtSize(textoDoPdf(v), 8), y, size: 8, font: negrito, color: cor });
        } else escrever(cortar(v, normal, 8, largura - m - xValor), xValor, normal, 8);
        y -= 11;
      }
    } else {
      const tam = b.colunas.length > 9 ? 6.5 : 7.5;
      const pesoTotal = b.colunas.reduce((s, c) => s + c.peso, 0);
      const larguras = b.colunas.map((c) => (c.peso / pesoTotal) * util);
      const xs = larguras.map((_, i) => m + larguras.slice(0, i).reduce((s, l) => s + l, 0));
      const desenhar = (celulas: CelulaDoPdf[], fonte: PDFFont, c = cor) => {
        b.colunas.forEach((col, i) => {
          const t = cortar(celula(celulas[i]), fonte, tam, larguras[i] - 4);
          if (col.direita || typeof celulas[i] === "number") page.drawText(t, { x: xs[i] + larguras[i] - 2 - fonte.widthOfTextAtSize(t, tam), y, size: tam, font: fonte, color: c });
          else page.drawText(t, { x: xs[i], y, size: tam, font: fonte, color: c });
        });
      };
      const cabecalho = () => {
        desenhar(b.colunas.map((c) => c.titulo), negrito);
        y -= 4;
        page.drawLine({ start: { x: m, y }, end: { x: largura - m, y }, thickness: 0.5, color: cinza });
        y -= tam + 3;
      };
      cabe(tam * 3);
      cabecalho();
      for (const l of b.linhas) {
        if (!cabe(tam + 3)) cabecalho();
        if (l.negrito) page.drawLine({ start: { x: m, y: y + tam + 1 }, end: { x: largura - m, y: y + tam + 1 }, thickness: 0.3, color: cinza });
        desenhar(l.celulas, l.negrito ? negrito : normal);
        y -= tam + 3;
      }
      y -= 6;
    }
  }

  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    const t = textoDoPdf(`${opcoes.rodape ? `${opcoes.rodape} - ` : ""}página ${i + 1} de ${paginas.length}`);
    p.drawText(t, { x: largura - m - normal.widthOfTextAtSize(t, 6.5), y: m - 14, size: 6.5, font: normal, color: cinza });
  });
  return pdf.save();
}
