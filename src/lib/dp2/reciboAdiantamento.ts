// Recibo do adiantamento salarial (vale) em PDF (30/11/2026, funcionalidade-758).
//
// O adiantamento lançado na competência (percentual do salário, pago no dia
// configurado da empresa) sai num recibo por colaborador, três por folha A4,
// para assinatura. A folha do mês desconta o valor.
//
// Puro, sem banco (o PDF sai em memória).

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export type ReciboDeAdiantamento = { colaborador: string; cpf: string | null; valor: number };

export type DadosDosRecibosDeAdiantamento = {
  empresa: string;
  documentoDaEmpresa: string | null;
  /** "06/2027". */
  competencia: string;
  /** "15/06/2027" ou nulo, se a empresa não tem o dia configurado. */
  dataDoPagamento: string | null;
  recibos: readonly ReciboDeAdiantamento[];
};

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const limpo = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7E -ÿ]/g, "");

/** O texto do recibo, para a tela e para o PDF. */
export function textoDoRecibo(d: Pick<DadosDosRecibosDeAdiantamento, "empresa" | "competencia" | "dataDoPagamento">, r: ReciboDeAdiantamento): string {
  return `Recebi de ${d.empresa} a importância de ${REAIS.format(r.valor)}, como adiantamento do salário da competência ${d.competencia}${d.dataDoPagamento ? `, pago em ${d.dataDoPagamento}` : ""}, a ser descontada na folha de pagamento do mês.`;
}

export async function pdfDosRecibosDeAdiantamento(d: DadosDosRecibosDeAdiantamento): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = rgb(0.08, 0.1, 0.16);
  const largura = 595.28;
  const altura = 841.89;
  const m = 40;
  const porPagina = 3;
  const alturaDoRecibo = (altura - 2 * m) / porPagina;
  for (let i = 0; i < d.recibos.length; i++) {
    if (i % porPagina === 0) pdf.addPage([largura, altura]);
    const page = pdf.getPage(pdf.getPageCount() - 1);
    const r = d.recibos[i];
    let y = altura - m - (i % porPagina) * alturaDoRecibo;
    const escrever = (t: string, x: number, tamanho = 10, fonte = normal) => page.drawText(limpo(t), { x, y, size: tamanho, font: fonte, color: cor });
    escrever("RECIBO DE ADIANTAMENTO SALARIAL", m, 13, negrito);
    const v = REAIS.format(r.valor);
    page.drawText(v, { x: largura - m - negrito.widthOfTextAtSize(v, 13), y, size: 13, font: negrito, color: cor });
    y -= 18;
    escrever(`${d.empresa}${d.documentoDaEmpresa ? ` · ${d.documentoDaEmpresa}` : ""}`, m, 9);
    y -= 14;
    escrever(`Colaborador(a): ${r.colaborador}${r.cpf ? ` · CPF ${r.cpf}` : ""}`, m, 10);
    y -= 22;
    // Quebra o texto na largura.
    let linha = "";
    for (const palavra of limpo(textoDoRecibo(d, r)).split(/\s+/)) {
      const tenta = linha ? `${linha} ${palavra}` : palavra;
      if (normal.widthOfTextAtSize(tenta, 10) > largura - 2 * m && linha) {
        escrever(linha, m);
        y -= 14;
        linha = palavra;
      } else linha = tenta;
    }
    if (linha) escrever(linha, m);
    y -= 50;
    page.drawLine({ start: { x: m, y }, end: { x: m + 260, y }, thickness: 0.6, color: cor });
    page.drawText(limpo(`Assinatura de ${r.colaborador}`), { x: m, y: y - 12, size: 9, font: normal, color: cor });
    page.drawText(limpo(`Local e data: ____________________`), { x: m + 300, y: y - 12, size: 9, font: normal, color: cor });
    if (i % porPagina !== porPagina - 1 && i < d.recibos.length - 1) {
      const corte = altura - m - ((i % porPagina) + 1) * alturaDoRecibo + 10;
      page.drawLine({ start: { x: m, y: corte }, end: { x: largura - m, y: corte }, thickness: 0.4, color: rgb(0.7, 0.7, 0.7), dashArray: [4, 4] });
    }
  }
  if (pdf.getPageCount() === 0) pdf.addPage([largura, altura]);
  return pdf.save();
}
