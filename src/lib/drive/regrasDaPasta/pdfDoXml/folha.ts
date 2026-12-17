// A folha A4 em que o DANFE e o DACTE são desenhados (17/12/2026, FUN-1420),
// sobre o pdf-lib. As medidas são em milímetros, a partir do canto de cima, como
// no manual da NF-e. Campo é uma caixa com o rótulo pequeno e o valor embaixo; o
// valor que não cabe diminui a letra e, no limite, é cortado.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { barrasDoCode128C } from "./code128";
import { gerarQrCode } from "./qrcode";

const PT = 72 / 25.4;
const LARGURA = 210;
const ALTURA = 297;
/** A margem dos dois lados, em cima e embaixo. */
export const MARGEM = 5;
export const UTIL = LARGURA - 2 * MARGEM;
export const FIM_DA_FOLHA = ALTURA - MARGEM;

const PRETO = rgb(0, 0, 0);
const CINZA = rgb(0.86, 0.86, 0.86);

/** A Helvetica padrão só desenha WinAnsi: troca o que ela não tem. */
export function desenhavel(t: string): string {
  return t
    .normalize("NFC")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E¡-ÿ]/g, "");
}

export type OpcoesDoTexto = { tamanho?: number; negrito?: boolean; alinhar?: "esquerda" | "centro" | "direita"; largura?: number };
export type CampoDaFileira = readonly [rotulo: string, valor: string, largura: number, opcoes?: OpcoesDoTexto];

export class Folha {
  readonly paginas: PDFPage[] = [];
  private pagina!: PDFPage;

  private constructor(
    readonly doc: PDFDocument,
    private readonly normal: PDFFont,
    private readonly negrito: PDFFont,
    /** Escrito em diagonal em toda folha, antes do resto, para ficar por baixo. */
    private readonly marcaDagua: string | null
  ) {}

  static async nova(titulo: string, marcaDagua: string | null): Promise<Folha> {
    const doc = await PDFDocument.create();
    doc.setTitle(desenhavel(titulo));
    doc.setCreator("Connect 41");
    const folha = new Folha(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), marcaDagua);
    folha.novaPagina();
    return folha;
  }

  novaPagina() {
    this.pagina = this.doc.addPage([LARGURA * PT, ALTURA * PT]);
    this.paginas.push(this.pagina);
    if (!this.marcaDagua) return;
    const tamanho = 54;
    const noEixo = this.negrito.widthOfTextAtSize(this.marcaDagua, tamanho) * Math.cos(Math.PI / 4);
    this.pagina.drawText(this.marcaDagua, { x: (LARGURA * PT - noEixo) / 2, y: (ALTURA * PT - noEixo) / 2, size: tamanho, font: this.negrito, color: CINZA, rotate: degrees(45) });
  }

  /** Volta a desenhar numa página já feita: o total de folhas só se sabe no fim. */
  irPara(indice: number) {
    this.pagina = this.paginas[indice];
  }

  larguraDe(t: string, tamanho: number, negrito = false): number {
    return (negrito ? this.negrito : this.normal).widthOfTextAtSize(desenhavel(t), tamanho) / PT;
  }

  /** `y` é a linha de base do texto. */
  texto(t: string, x: number, y: number, { tamanho = 7, negrito = false, alinhar = "esquerda", largura = 0 }: OpcoesDoTexto = {}) {
    const limpo = desenhavel(t);
    if (!limpo.trim()) return;
    const sobra = largura - this.larguraDe(limpo, tamanho, negrito);
    const recuo = alinhar === "direita" ? sobra : alinhar === "centro" ? sobra / 2 : 0;
    this.pagina.drawText(limpo, { x: (x + recuo) * PT, y: (ALTURA - y) * PT, size: tamanho, font: negrito ? this.negrito : this.normal, color: PRETO });
  }

  caixa(x: number, y: number, largura: number, altura: number) {
    this.pagina.drawRectangle({ x: x * PT, y: (ALTURA - y - altura) * PT, width: largura * PT, height: altura * PT, borderColor: PRETO, borderWidth: 0.5 });
  }

  linha(x1: number, y1: number, x2: number, y2: number, tracejada = false) {
    this.pagina.drawLine({
      start: { x: x1 * PT, y: (ALTURA - y1) * PT },
      end: { x: x2 * PT, y: (ALTURA - y2) * PT },
      thickness: 0.4,
      color: PRETO,
      ...(tracejada ? { dashArray: [2, 2] } : {}),
    });
  }

  /** Quebra nas palavras; a palavra maior que a linha é partida. */
  quebrar(t: string, largura: number, tamanho: number, negrito = false): string[] {
    const linhas: string[] = [];
    for (const paragrafo of t.split(/\r?\n|\|/)) {
      let atual = "";
      for (let palavra of desenhavel(paragrafo).split(" ").filter(Boolean)) {
        while (this.larguraDe(palavra, tamanho, negrito) > largura) {
          let n = palavra.length - 1;
          while (n > 1 && this.larguraDe(palavra.slice(0, n), tamanho, negrito) > largura) n--;
          if (atual) linhas.push(atual);
          atual = "";
          linhas.push(palavra.slice(0, n));
          palavra = palavra.slice(n);
        }
        const junto = atual ? `${atual} ${palavra}` : palavra;
        if (this.larguraDe(junto, tamanho, negrito) <= largura) atual = junto;
        else {
          linhas.push(atual);
          atual = palavra;
        }
      }
      if (atual) linhas.push(atual);
    }
    return linhas;
  }

  /** Uma caixa com o rótulo em cima e o valor embaixo. */
  campo(rotulo: string, valor: string, x: number, y: number, largura: number, altura = 7, { tamanho = 8, negrito = false, alinhar = "esquerda" }: OpcoesDoTexto = {}) {
    this.caixa(x, y, largura, altura);
    this.texto(rotulo.toUpperCase(), x + 0.8, y + 2.1, { tamanho: 4.8 });
    const cabe = largura - 1.8;
    let letra = tamanho;
    while (letra > 5 && this.larguraDe(valor, letra, negrito) > cabe) letra -= 0.5;
    let mostrado = desenhavel(valor);
    while (mostrado.length > 1 && this.larguraDe(mostrado, letra, negrito) > cabe) mostrado = mostrado.slice(0, -1);
    this.texto(mostrado, x + 0.9, y + altura - 1.4, { tamanho: letra, negrito, alinhar, largura: cabe });
  }

  /** Campos lado a lado. Devolve onde a fileira acaba. */
  fileira(y: number, campos: readonly CampoDaFileira[], altura = 7, x = MARGEM): number {
    let atual = x;
    for (const [rotulo, valor, largura, opcoes] of campos) {
      this.campo(rotulo, valor, atual, y, largura, altura, opcoes);
      atual += largura;
    }
    return y + altura;
  }

  titulo(t: string, y: number): number {
    this.texto(t.toUpperCase(), MARGEM, y + 2.6, { tamanho: 5.8, negrito: true });
    return y + 3.4;
  }

  barras(digitos: string, x: number, y: number, largura: number, altura: number) {
    const barras = barrasDoCode128C(digitos);
    const modulo = largura / barras.reduce((s, b) => s + b, 0);
    let atual = x;
    barras.forEach((b, i) => {
      if (i % 2 === 0) this.pagina.drawRectangle({ x: atual * PT, y: (ALTURA - y - altura) * PT, width: b * modulo * PT, height: altura * PT, color: PRETO });
      atual += b * modulo;
    });
  }

  qrCode(conteudo: string, x: number, y: number, lado: number) {
    const { grade } = gerarQrCode(conteudo);
    const modulo = lado / grade.length;
    grade.forEach((linha, i) => {
      for (let j = 0; j < linha.length; j++) {
        if (!linha[j]) continue;
        let fim = j;
        while (linha[fim + 1]) fim++;
        // Um retângulo por trecho preto, um pouco mais alto: sem a folga aparecem riscos brancos entre as linhas.
        this.pagina.drawRectangle({ x: (x + j * modulo) * PT, y: (ALTURA - y - (i + 1) * modulo) * PT, width: (fim - j + 1) * modulo * PT, height: modulo * PT * 1.02, color: PRETO });
        j = fim;
      }
    });
  }

  async bytes(): Promise<Uint8Array> {
    return this.doc.save();
  }
}

// ─── Formatos ────────────────────────────────────────────────────────────────

/** "1234.5" → "1.234,50", com mais casas se o XML tiver; "" quando não há valor. */
export function numero(v: string, casas = 2): string {
  if (!v || !Number.isFinite(Number(v))) return "";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: Math.max(casas, 4) }).format(Number(v));
}

export function dinheiro(v: string): string {
  if (!v || !Number.isFinite(Number(v))) return "";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v));
}

/** A data como está escrita, sem converter fuso: "2026-11-05T22:10:00-03:00" → "05/11/2026". */
export function data(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export const hora = (iso: string) => /T(\d{2}:\d{2}:\d{2})/.exec(iso)?.[1] ?? "";
export const dataEHora = (iso: string) => [data(iso), hora(iso)].filter(Boolean).join(" ");
export const chaveEmBlocos = (chave: string) => chave.replace(/(\d{4})(?=\d)/g, "$1 ");
export const cep = (t: string) => t.replace(/^(\d{5})(\d{3})$/, "$1-$2");

export function telefone(t: string): string {
  const d = t.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  const m = /^(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d;
}
