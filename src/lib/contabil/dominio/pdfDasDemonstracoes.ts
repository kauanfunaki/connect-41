// O PDF das demonstrações para o cliente (18/12/2026, FUN-1467): Balanço patrimonial, DRE, DFC, DLPA
// e, em anexo, o balancete com as sintéticas. Com a marca do escritório no cabeçalho de toda página
// (logo, quando o escritório tem e é PNG ou JPG; senão só o nome), a empresa, o CNPJ e o período, e a
// assinatura do contador no fim das demonstrações (nome e CRC do cadastro, ou a linha em branco).
//
// pdf-lib com as fontes padrão, como os PDFs do DP (`src/lib/dp2/tabelaPdf.ts`, de onde vem o filtro
// de caracteres). Puro: o servidor passa os bytes do logo.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { textoDoPdf } from "@/lib/dp2/tabelaPdf";
import { formatInstantDate } from "@/lib/format";
import { porcentagemBR, valorDaDemonstracao, type Demonstracao, type Demonstracoes, type LinhaDaDemonstracao } from "./demonstracoes";
import { competenciaBR, saldoComLado } from "./regras";

export type CabecalhoDoPdf = {
  escritorio: { nome: string; logo: { bytes: Uint8Array; tipo: "png" | "jpg" } | null; cor: string | null };
  empresa: { nome: string; documento: string | null };
  competencia: string;
  /** O período que o balancete importado traz ("01/01/2026 a 31/03/2026"), se trouxe. */
  periodo: string | null;
  contador: { nome: string | null; crc: string | null };
  geradoEm: Date;
};

type Coluna = { titulo: string; peso: number; direita?: boolean };
type Linha = { celulas: string[]; negrito?: boolean; recuo?: number };
type Bloco =
  | { tipo: "titulo"; texto: string }
  | { tipo: "texto"; texto: string; cinza?: boolean }
  | { tipo: "tabela"; colunas: Coluna[]; linhas: Linha[]; /** A coluna que leva o recuo (padrão: a primeira). */ recuoNaColuna?: number }
  | { tipo: "assinatura" }
  | { tipo: "quebra" };

/** "#1F5EEA" → cor do pdf-lib; inválida → o azul escuro padrão. */
function corDe(hex: string | null): RGB {
  const m = hex && /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return rgb(0.1, 0.2, 0.42);
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const dataBR = (d: Date) => formatInstantDate(d);

/** As colunas e as linhas de uma demonstração (Balanço, DRE) com a vertical e, se houver, a horizontal. */
function tabelaDaDemonstracao(linhas: readonly LinhaDaDemonstracao[], av: string, comAnterior: boolean): Bloco {
  const colunas: Coluna[] = [
    { titulo: "", peso: 5 },
    { titulo: "Valor (R$)", peso: 1.6, direita: true },
    { titulo: av, peso: 0.9, direita: true },
    ...(comAnterior
      ? [
          { titulo: "Anterior (R$)", peso: 1.6, direita: true },
          { titulo: "AH", peso: 0.9, direita: true },
        ]
      : []),
  ];
  return {
    tipo: "tabela",
    colunas,
    linhas: linhas.map((l) => ({
      celulas: [l.rotulo, valorDaDemonstracao(l.valor), porcentagemBR(l.av), ...(comAnterior ? [l.anterior == null ? "-" : valorDaDemonstracao(l.anterior), porcentagemBR(l.ah)] : [])],
      negrito: l.nivel === 0,
      recuo: l.nivel === 1 ? 1 : 0,
    })),
  };
}

function blocosDe(d: Demonstracao): Bloco[] {
  if ("motivo" in d) return [{ tipo: "texto", texto: `Não montada: ${d.motivo}`, cinza: true }];
  return [
    {
      tipo: "tabela",
      colunas: [
        { titulo: "", peso: 6 },
        { titulo: "Valor (R$)", peso: 2, direita: true },
      ],
      linhas: d.linhas.map((l) => ({ celulas: [l.rotulo, valorDaDemonstracao(l.valor)], negrito: !!l.total, recuo: l.nivel })),
    },
    ...d.avisos.map((a): Bloco => ({ tipo: "texto", texto: a, cinza: true })),
  ];
}

/** Os blocos do documento, na ordem em que saem. */
export function blocosDasDemonstracoes(d: Demonstracoes): Bloco[] {
  const comAnterior = !!d.comparadoCom;
  const nota = comAnterior ? `AV = análise vertical; AH = variação contra ${competenciaBR(d.comparadoCom!)}.` : "AV = análise vertical.";
  return [
    { tipo: "titulo", texto: "Balanço patrimonial" },
    { tipo: "texto", texto: "Ativo", cinza: true },
    tabelaDaDemonstracao(d.balanco.ativo, "AV", comAnterior),
    { tipo: "texto", texto: "Passivo e patrimônio líquido", cinza: true },
    tabelaDaDemonstracao(d.balanco.passivo, "AV", comAnterior),
    { tipo: "texto", texto: nota, cinza: true },
    { tipo: "assinatura" },
    { tipo: "quebra" },
    { tipo: "titulo", texto: "Demonstração do resultado do exercício (DRE)" },
    tabelaDaDemonstracao(d.dre.linhas, "AV", comAnterior),
    { tipo: "texto", texto: `${nota} A AV da DRE é sobre a receita líquida.`, cinza: true },
    { tipo: "assinatura" },
    { tipo: "quebra" },
    { tipo: "titulo", texto: "Demonstração dos fluxos de caixa (DFC) - método indireto" },
    ...blocosDe(d.dfc),
    { tipo: "titulo", texto: "Demonstração de lucros ou prejuízos acumulados (DLPA)" },
    ...blocosDe(d.dlpa),
    { tipo: "assinatura" },
    { tipo: "quebra" },
    { tipo: "titulo", texto: "Balancete de verificação" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Classificação", peso: 1.4 },
        { titulo: "Descrição", peso: 3.6 },
        { titulo: "Saldo anterior", peso: 1.5, direita: true },
        { titulo: "Débito", peso: 1.3, direita: true },
        { titulo: "Crédito", peso: 1.3, direita: true },
        { titulo: "Saldo atual", peso: 1.5, direita: true },
      ],
      recuoNaColuna: 1,
      linhas: d.balancete.contas.map((c) => ({
        celulas: [c.classificacao, c.descricao, saldoComLado(c.saldoAnterior), valorDaDemonstracao(c.debito), valorDaDemonstracao(c.credito), saldoComLado(c.saldoAtual)],
        negrito: c.sintetica,
        recuo: Math.max(0, Math.min(c.nivel - 1, 5)),
      })),
    },
  ];
}

/** O PDF inteiro. */
export async function pdfDasDemonstracoes(d: Demonstracoes, cab: CabecalhoDoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(textoDoPdf(`Demonstrações contábeis - ${cab.empresa.nome} - ${competenciaBR(cab.competencia)}`));
  pdf.setCreator("Connect");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | null = null;
  if (cab.escritorio.logo) {
    try {
      logo = cab.escritorio.logo.tipo === "png" ? await pdf.embedPng(cab.escritorio.logo.bytes) : await pdf.embedJpg(cab.escritorio.logo.bytes);
    } catch {
      logo = null; // logo corrompido: vai só o nome
    }
  }
  const cor = rgb(0.08, 0.1, 0.16);
  const cinza = rgb(0.45, 0.47, 0.52);
  const marca = corDe(cab.escritorio.cor);
  const [largura, altura] = [595.28, 841.89];
  const m = 36;
  const util = largura - 2 * m;
  let page!: PDFPage;
  let y = 0;

  const escrever = (t: string, x: number, fonte: PDFFont, tam: number, c = cor) => page.drawText(textoDoPdf(t), { x, y, size: tam, font: fonte, color: c });
  const cortar = (t: string, fonte: PDFFont, tam: number, max: number) => {
    let s = textoDoPdf(t);
    if (fonte.widthOfTextAtSize(s, tam) <= max) return s;
    while (s.length > 1 && fonte.widthOfTextAtSize(`${s}.`, tam) > max) s = s.slice(0, -1);
    return `${s}.`;
  };
  const periodo = cab.periodo ? `Período: ${cab.periodo}` : `Competência: ${competenciaBR(cab.competencia)}`;

  const cabecalho = () => {
    y = altura - m;
    let x = m;
    if (logo) {
      // Até 30 pt de altura e 120 de largura, sem deformar.
      const proporcao = logo.width / logo.height;
      const w = Math.min(proporcao * 30, 120);
      const h = w / proporcao;
      page.drawImage(logo, { x, y: y - h + 8, width: w, height: h });
      x += w + 10;
    }
    escrever(cortar(cab.escritorio.nome, negrito, 11, largura / 2 - x), x, negrito, 11);
    const direita = (t: string, dy: number, fonte = normal, tam = 8) => {
      const s = cortar(t, fonte, tam, largura / 2 - m);
      page.drawText(s, { x: largura - m - fonte.widthOfTextAtSize(s, tam), y: y - dy, size: tam, font: fonte, color: cor });
    };
    direita(cab.empresa.nome, 0, negrito, 9);
    if (cab.empresa.documento) direita(cab.empresa.documento, 11);
    direita(periodo, cab.empresa.documento ? 22 : 11);
    y -= 32;
    page.drawLine({ start: { x: m, y }, end: { x: largura - m, y }, thickness: 1.2, color: marca });
    y -= 18;
  };
  const novaPagina = () => {
    page = pdf.addPage([largura, altura]);
    cabecalho();
  };
  const cabe = (h: number) => {
    if (y - h < m + 16) {
      novaPagina();
      return false;
    }
    return true;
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

  novaPagina();
  {
    for (const b of blocosDasDemonstracoes(d)) {
      if (b.tipo === "quebra") novaPagina();
      else if (b.tipo === "titulo") {
        cabe(30);
        y -= 4;
        escrever(b.texto, m, negrito, 12, marca);
        y -= 18;
      } else if (b.tipo === "texto") {
        for (const l of quebrarLinhas(b.texto, normal, 7.5, util)) {
          cabe(11);
          escrever(l, m, normal, 7.5, b.cinza ? cinza : cor);
          y -= 11;
        }
        y -= 2;
      } else if (b.tipo === "assinatura") {
        cabe(70);
        y -= 40;
        const meio = largura / 2;
        page.drawLine({ start: { x: meio - 110, y }, end: { x: meio + 110, y }, thickness: 0.5, color: cor });
        y -= 11;
        const linhas = [cab.contador.nome ?? "Contador responsável", cab.contador.crc ? `CRC ${cab.contador.crc}` : "CRC"];
        for (const t of linhas) {
          const s = textoDoPdf(t);
          page.drawText(s, { x: meio - normal.widthOfTextAtSize(s, 8) / 2, y, size: 8, font: normal, color: cab.contador.nome ? cor : cinza });
          y -= 10;
        }
        y -= 6;
      } else {
        const tam = 7.5;
        const pesoTotal = b.colunas.reduce((s, c) => s + c.peso, 0);
        const larguras = b.colunas.map((c) => (c.peso / pesoTotal) * util);
        const xs = larguras.map((_, i) => m + larguras.slice(0, i).reduce((s, l) => s + l, 0));
        const linha = (celulas: string[], fonte: PDFFont, recuo = 0) => {
          b.colunas.forEach((col, i) => {
            const x0 = xs[i] + (i === (b.recuoNaColuna ?? 0) ? recuo * 8 : 0);
            const t = cortar(celulas[i] ?? "", fonte, tam, larguras[i] - 4 - (x0 - xs[i]));
            if (col.direita) page.drawText(t, { x: xs[i] + larguras[i] - 2 - fonte.widthOfTextAtSize(t, tam), y, size: tam, font: fonte, color: cor });
            else page.drawText(t, { x: x0, y, size: tam, font: fonte, color: cor });
          });
        };
        const titulos = () => {
          if (b.colunas.every((c) => !c.titulo)) return;
          linha(
            b.colunas.map((c) => c.titulo),
            negrito,
          );
          y -= 4;
          page.drawLine({ start: { x: m, y }, end: { x: largura - m, y }, thickness: 0.5, color: cinza });
          y -= tam + 3;
        };
        cabe(tam * 3);
        titulos();
        for (const l of b.linhas) {
          if (!cabe(tam + 4)) titulos();
          if (l.negrito) page.drawLine({ start: { x: m, y: y + tam + 1.5 }, end: { x: largura - m, y: y + tam + 1.5 }, thickness: 0.2, color: cinza });
          linha(l.celulas, l.negrito ? negrito : normal, l.recuo ?? 0);
          y -= tam + 4;
        }
        y -= 8;
      }
    }
    const paginas = pdf.getPages();
    paginas.forEach((p, i) => {
      const t = textoDoPdf(`Gerado pelo Connect em ${dataBR(cab.geradoEm)} - página ${i + 1} de ${paginas.length}`);
      p.drawText(t, { x: largura - m - normal.widthOfTextAtSize(t, 6.5), y: m - 16, size: 6.5, font: normal, color: cinza });
    });
    return pdf.save();
  }
}

/** "Demonstrações - Empresa - 03-2026.pdf", sem caractere que o Windows recusa. */
export function nomeDoPdf(empresa: string, competencia: string): string {
  const limpo = empresa.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `Demonstrações contábeis - ${limpo} - ${competencia.slice(5, 7)}-${competencia.slice(0, 4)}.pdf`;
}
