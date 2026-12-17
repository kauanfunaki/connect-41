// O texto do PDF na ordem em que ele foi escrito no arquivo (17/12/2026,
// FUN-1420). O `textoDaPagina` (src/lib/contabil/textoDoPdf.ts) junta tudo que
// está na mesma altura, como o pdfplumber. Os robôs do n8n e os do Victor leem
// de outro jeito, e as expressões deles dependem disso:
//
// - n8n ("Extract from PDF"): a ordem do arquivo, com linha nova só quando a
//   altura muda, sem pôr espaço entre os pedaços;
// - PyMuPDF (`get_text()`): a ordem do arquivo, e o pedaço que começa longe do
//   anterior (mais de 0,8 da letra) vira outra linha, mesmo na mesma altura.
//   É o que mantém cada valor embaixo do rótulo dele.

import type { StructuredTextItem } from "unpdf";

type Pedaco = Pick<StructuredTextItem, "str" | "x" | "y" | "width" | "fontSize">;

/** Como o n8n: linha nova quando a altura muda. */
export function textoComoN8n(paginas: readonly (readonly Pedaco[])[]): string {
  return paginas
    .map((pedacos) => {
      let saida = "";
      let ultimaY: number | null = null;
      for (const p of pedacos) {
        saida += ultimaY === null || ultimaY === p.y ? p.str : `\n${p.str}`;
        ultimaY = p.y;
      }
      return saida;
    })
    .join("\n\n");
}

/** Frações da letra, como no MuPDF: até aqui é a mesma palavra; até ali, um espaço; além, outra linha. */
const MESMA_PALAVRA = 0.15;
const MESMA_LINHA = 0.8;

/** Como o PyMuPDF: as linhas da página, sem as vazias. */
export function linhasComoPyMuPdf(pedacos: readonly Pedaco[]): string[] {
  const linhas: string[] = [];
  let fim: { x: number; y: number } | null = null;
  for (const p of pedacos) {
    if (!p.str.trim()) continue;
    const letra = p.fontSize || 10;
    const distancia = fim ? (p.x - fim.x) / letra : Number.POSITIVE_INFINITY;
    const junto = fim !== null && Math.abs(p.y - fim.y) < letra * 0.1 && distancia > -0.5 && distancia < MESMA_LINHA;
    if (junto) linhas[linhas.length - 1] += (distancia > MESMA_PALAVRA ? " " : "") + p.str;
    else linhas.push(p.str);
    fim = { x: p.x + p.width, y: p.y };
  }
  return linhas.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}
