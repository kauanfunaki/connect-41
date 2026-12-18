// O papel simples das telas do Contábil (18/12/2026): o informe de rendimentos
// da Distribuição de lucros (FUN-1470) e a Carta de responsabilidade
// (FUN-1468). A4, Helvetica, margem de 50, como o recibo da baixa e o
// comprovante do envio, com os mesmos `textoParaPdf` e `quebrarLinhas` (a fonte
// padrão só escreve WinAnsi). Quebra página quando o texto não cabe.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { quebrarLinhas, textoParaPdf } from "@/lib/financeiro/baixa/recibo";

export type BlocoDoPapel =
  | { tipo: "titulo"; texto: string }
  | { tipo: "subtitulo"; texto: string }
  | { tipo: "paragrafo"; texto: string }
  | { tipo: "pares"; pares: { rotulo: string; valor: string }[] }
  | { tipo: "tabela"; colunas: string[]; linhas: string[][]; larguras: number[]; destaqueNaUltima?: boolean }
  | { tipo: "espaco"; altura: number }
  | { tipo: "assinatura"; linhas: string[] };

const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 50;
const CINZA = rgb(0.35, 0.35, 0.35);

export async function pdfSimples(blocos: readonly BlocoDoPapel[], rodape?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const util = A4.largura - 2 * MARGEM;
  let pagina: PDFPage = doc.addPage([A4.largura, A4.altura]);
  let y = A4.altura - MARGEM;

  const garantir = (altura: number) => {
    if (y - altura < MARGEM + 20) {
      pagina = doc.addPage([A4.largura, A4.altura]);
      y = A4.altura - MARGEM;
    }
  };
  const escrever = (texto: string, x: number, tamanho: number, f: PDFFont, cor = rgb(0, 0, 0)) => pagina.drawText(textoParaPdf(texto), { x, y, size: tamanho, font: f, color: cor });
  const linhasDe = (texto: string, largura: number, tamanho: number, f: PDFFont) => quebrarLinhas(textoParaPdf(texto), largura, (t) => f.widthOfTextAtSize(t, tamanho));

  for (const b of blocos) {
    if (b.tipo === "espaco") {
      y -= b.altura;
      continue;
    }
    if (b.tipo === "titulo" || b.tipo === "subtitulo") {
      const tamanho = b.tipo === "titulo" ? 15 : 11.5;
      for (const l of linhasDe(b.texto, util, tamanho, negrito)) {
        garantir(tamanho + 6);
        escrever(l, MARGEM, tamanho, negrito);
        y -= tamanho + 5;
      }
      y -= 6;
      continue;
    }
    if (b.tipo === "paragrafo") {
      for (const trecho of b.texto.split(/\n+/)) {
        for (const l of linhasDe(trecho, util, 10.5, fonte)) {
          garantir(15);
          escrever(l, MARGEM, 10.5, fonte);
          y -= 15;
        }
        y -= 6;
      }
      continue;
    }
    if (b.tipo === "pares") {
      for (const p of b.pares) {
        garantir(15);
        escrever(p.rotulo, MARGEM, 9.5, negrito, CINZA);
        for (const l of linhasDe(p.valor, util - 150, 10, fonte)) {
          garantir(14);
          escrever(l, MARGEM + 150, 10, fonte);
          y -= 14;
        }
      }
      y -= 8;
      continue;
    }
    if (b.tipo === "tabela") {
      const xs = b.larguras.reduce<number[]>((acc, _w, i) => [...acc, i === 0 ? MARGEM : acc[i - 1] + b.larguras[i - 1]], []);
      const linha = (celulas: string[], f: PDFFont) => {
        garantir(16);
        celulas.forEach((c, i) => {
          const texto = linhasDe(c, b.larguras[i] - 6, 9.5, f)[0] ?? "";
          // As colunas depois da primeira são números: alinhados à direita.
          const x = i === 0 ? xs[i] : xs[i] + b.larguras[i] - 6 - f.widthOfTextAtSize(textoParaPdf(texto), 9.5);
          escrever(texto, x, 9.5, f);
        });
        y -= 16;
      };
      linha(b.colunas, negrito);
      pagina.drawLine({ start: { x: MARGEM, y: y + 12 }, end: { x: MARGEM + util, y: y + 12 }, thickness: 0.5, color: CINZA });
      b.linhas.forEach((l, i) => linha(l, b.destaqueNaUltima && i === b.linhas.length - 1 ? negrito : fonte));
      y -= 8;
      continue;
    }
    if (b.tipo === "assinatura") {
      garantir(60 + b.linhas.length * 13);
      y -= 30;
      pagina.drawLine({ start: { x: MARGEM, y }, end: { x: MARGEM + 250, y }, thickness: 0.6 });
      y -= 13;
      for (const l of b.linhas) {
        escrever(l, MARGEM, 10, fonte);
        y -= 13;
      }
      y -= 6;
    }
  }

  if (rodape) {
    const paginas = doc.getPages();
    paginas.forEach((p, i) => {
      const texto = textoParaPdf(`${rodape} — página ${i + 1} de ${paginas.length}`);
      p.drawText(texto, { x: MARGEM, y: 28, size: 8, font: fonte, color: CINZA });
    });
  }
  return doc.save();
}
