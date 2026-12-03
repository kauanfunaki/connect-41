// Ficha financeira anual do colaborador (30/11/2026, funcionalidade-861).
//
// Como na Domínio (Relatórios › Informativos › Anuais › Ficha financeira):
// cada rubrica mês a mês, com o 13º, as férias e a rescisão, os totais e as
// bases de INSS, IRRF e FGTS. Só entram as competências fechadas, os recibos
// de férias gravados e a rescisão gravada do ano.
//
// As férias gozadas já aparecem na folha do mês (para o INSS e o FGTS do mês,
// com o líquido pago descontado): a coluna "Férias" mostra o recibo e fica fora
// do total das rubricas, para não contar duas vezes; o líquido dela entra no
// líquido pago do ano.
//
// Puro, sem banco (o PDF e a planilha saem em memória).

import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { r2 } from "@/lib/rescisao/constantes";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export type ItemDaFicha = { codigo: string | null; nome: string; tipo: string; valor: number };

export type CalculoDaFicha = {
  mes: number;
  tipo: string;
  itens: readonly ItemDaFicha[];
  proventos: number;
  descontos: number;
  liquido: number;
  baseInss: number;
  inss: number;
  baseIrrf: number;
  irrf: number;
  baseFgts: number;
  fgts: number;
};

export type ReciboDaFicha = { itens: readonly ItemDaFicha[]; liquido: number; inss: number; irrf: number; fgts: number };

export type ColunaDaFicha = { chave: string; titulo: string; informativa: boolean };

export type LinhaDaFicha = { chave: string; codigo: string | null; nome: string; tipo: string; valores: Record<string, number>; total: number };

export type FichaFinanceira = {
  ano: number;
  colunas: ColunaDaFicha[];
  rubricas: LinhaDaFicha[];
  totais: LinhaDaFicha[];
  /** O líquido pago no ano: folhas, 13º, recibos de férias e rescisão. */
  liquidoPago: number;
  vazia: boolean;
};

const ORDEM_DO_TIPO: Record<string, number> = { PROVENTO: 0, DESCONTO: 1, INFORMATIVA: 2 };

export function montarFicha(ano: number, calculos: readonly CalculoDaFicha[], ferias: readonly ReciboDaFicha[], rescisoes: readonly ReciboDaFicha[]): FichaFinanceira {
  const colunas: ColunaDaFicha[] = [];
  const temMes = (m: number) => calculos.some((c) => c.tipo === "MENSAL" && c.mes === m);
  for (let m = 1; m <= 12; m++) if (temMes(m)) colunas.push({ chave: `M${m}`, titulo: MESES[m - 1], informativa: false });
  if (calculos.some((c) => c.tipo === "DECIMO_1")) colunas.push({ chave: "D1", titulo: "13º (1ª)", informativa: false });
  if (calculos.some((c) => c.tipo === "DECIMO_2")) colunas.push({ chave: "D2", titulo: "13º", informativa: false });
  if (ferias.length) colunas.push({ chave: "FE", titulo: "Férias", informativa: true });
  if (rescisoes.length) colunas.push({ chave: "RE", titulo: "Rescisão", informativa: false });

  const linhas = new Map<string, LinhaDaFicha>();
  const somar = (coluna: string, it: ItemDaFicha) => {
    if (!(it.valor > 0)) return;
    const chave = `${it.codigo ?? ""}|${it.nome}|${it.tipo}`;
    const l = linhas.get(chave) ?? { chave, codigo: it.codigo, nome: it.nome, tipo: it.tipo, valores: {}, total: 0 };
    l.valores[coluna] = r2((l.valores[coluna] ?? 0) + it.valor);
    linhas.set(chave, l);
  };
  const colunaDo = (c: CalculoDaFicha) => (c.tipo === "MENSAL" ? `M${c.mes}` : c.tipo === "DECIMO_1" ? "D1" : "D2");
  for (const c of calculos) for (const it of c.itens) somar(colunaDo(c), it);
  for (const f of ferias) for (const it of f.itens) somar("FE", it);
  for (const r of rescisoes) for (const it of r.itens) somar("RE", it);
  const informativas = new Set(colunas.filter((c) => c.informativa).map((c) => c.chave));
  const rubricas = [...linhas.values()]
    .map((l) => ({ ...l, total: r2(Object.entries(l.valores).reduce((s, [k, v]) => s + (informativas.has(k) ? 0 : v), 0)) }))
    .sort((a, b) => (ORDEM_DO_TIPO[a.tipo] ?? 9) - (ORDEM_DO_TIPO[b.tipo] ?? 9) || (a.codigo ?? "999").localeCompare(b.codigo ?? "999") || a.nome.localeCompare(b.nome, "pt-BR"));

  type Campo = "proventos" | "descontos" | "liquido" | "baseInss" | "inss" | "baseIrrf" | "irrf" | "baseFgts" | "fgts";
  const TOTAIS: [Campo, string][] = [
    ["proventos", "Total de proventos"],
    ["descontos", "Total de descontos"],
    ["liquido", "Líquido"],
    ["baseInss", "Base do INSS"],
    ["inss", "INSS"],
    ["baseIrrf", "Base do IRRF"],
    ["irrf", "IRRF"],
    ["baseFgts", "Base do FGTS"],
    ["fgts", "FGTS"],
  ];
  const doRecibo = (r: ReciboDaFicha, campo: Campo): number | null => {
    const soma = (tipo: string) => r2(r.itens.filter((i) => i.tipo === tipo).reduce((s, i) => s + i.valor, 0));
    if (campo === "proventos") return soma("PROVENTO");
    if (campo === "descontos") return soma("DESCONTO");
    if (campo === "liquido") return r.liquido;
    if (campo === "inss") return r.inss;
    if (campo === "irrf") return r.irrf;
    if (campo === "fgts") return r.fgts;
    return null;
  };
  const totais: LinhaDaFicha[] = TOTAIS.map(([campo, nome]) => {
    const valores: Record<string, number> = {};
    for (const c of calculos) valores[colunaDo(c)] = r2((valores[colunaDo(c)] ?? 0) + c[campo]);
    for (const [k, lista] of [["FE", ferias], ["RE", rescisoes]] as const) {
      for (const r of lista) {
        const v = doRecibo(r, campo);
        if (v !== null) valores[k] = r2((valores[k] ?? 0) + v);
      }
    }
    const total = r2(Object.entries(valores).reduce((s, [k, v]) => s + (informativas.has(k) ? 0 : v), 0));
    return { chave: campo, codigo: null, nome, tipo: "TOTAL", valores, total };
  });
  const liquidoPago = r2(calculos.reduce((s, c) => s + c.liquido, 0) + ferias.reduce((s, f) => s + f.liquido, 0) + rescisoes.reduce((s, r) => s + r.liquido, 0));
  return { ano, colunas, rubricas, totais, liquidoPago, vazia: colunas.length === 0 };
}

// ─── Saídas ─────────────────────────────────────────────────────────────────

export type CabecalhoDaFicha = { empresa: string; documentoDaEmpresa: string | null; colaborador: string; cpf: string | null; admissao: string | null; cargo: string | null };

const NUM = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tituloDoTipo = (tipo: string) => tipo === "TOTAL" ? "" : tipo === "PROVENTO" ? "Provento" : tipo === "DESCONTO" ? "Desconto" : "Informativa";
const limpo = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7E -ÿ]/g, "");

export async function planilhaDaFicha(f: FichaFinanceira, cab: CabecalhoDaFicha): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Ficha ${f.ano}`);
  ws.addRow([`Ficha financeira ${f.ano} · ${cab.colaborador}${cab.cpf ? ` · CPF ${cab.cpf}` : ""}`]).font = { bold: true, size: 12 };
  ws.addRow([`${cab.empresa}${cab.documentoDaEmpresa ? ` · ${cab.documentoDaEmpresa}` : ""}${cab.admissao ? ` · admissão ${cab.admissao.split("-").reverse().join("/")}` : ""}`]);
  ws.addRow([]);
  const cabecalho = ws.addRow(["Código", "Rubrica", "Tipo", ...f.colunas.map((c) => (c.informativa ? `${c.titulo} (recibo)` : c.titulo)), "Total"]);
  cabecalho.font = { bold: true };
  for (const l of f.rubricas) ws.addRow([l.codigo ?? "", l.nome, tituloDoTipo(l.tipo), ...f.colunas.map((c) => l.valores[c.chave] ?? null), l.total]);
  ws.addRow([]);
  for (const l of f.totais) ws.addRow(["", l.nome, "", ...f.colunas.map((c) => l.valores[c.chave] ?? null), l.total]).font = { bold: l.chave === "liquido" };
  ws.addRow(["", "Líquido pago no ano (com os recibos de férias)", "", ...f.colunas.map(() => null), f.liquidoPago]).font = { bold: true };
  ws.getColumn(1).width = 8;
  ws.getColumn(2).width = 40;
  ws.getColumn(3).width = 11;
  for (let i = 4; i <= 4 + f.colunas.length; i++) {
    ws.getColumn(i).width = 12;
    ws.getColumn(i).numFmt = "#,##0.00";
  }
  if (f.colunas.some((c) => c.informativa)) {
    ws.addRow([]);
    ws.addRow(["", "Férias (recibo): as férias gozadas já entram na folha do mês; a coluna é informativa e fica fora do total das rubricas."]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function pdfDaFicha(f: FichaFinanceira, cab: CabecalhoDaFicha): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = rgb(0.08, 0.1, 0.16);
  const cinza = rgb(0.45, 0.47, 0.52);
  const largura = 841.89;
  const altura = 595.28;
  const m = 28;
  const larguraDoNome = 150;
  const xNome = m + 30;
  const xTipo = xNome + larguraDoNome;
  const xValores = xTipo + 40;
  const colunas = [...f.colunas.map((c) => ({ chave: c.chave, titulo: c.informativa ? `${c.titulo}*` : c.titulo })), { chave: "TOTAL", titulo: "Total" }];
  const larguraDaColuna = (largura - m - xValores) / colunas.length;
  const tamanho = colunas.length > 14 ? 5.5 : 6.5;
  let page = pdf.addPage([largura, altura]);
  let y = altura - m;
  const texto = (t: string, x: number, fonte = normal, tam = tamanho, c = cor) => page.drawText(limpo(t), { x, y, size: tam, font: fonte, color: c });
  const direita = (t: string, xFim: number, fonte = normal) => page.drawText(limpo(t), { x: xFim - fonte.widthOfTextAtSize(limpo(t), tamanho), y, size: tamanho, font: fonte, color: cor });
  const cabecalho = () => {
    texto(`FICHA FINANCEIRA ${f.ano}`, m, negrito, 11);
    y -= 14;
    texto(`${cab.colaborador}${cab.cpf ? ` · CPF ${cab.cpf}` : ""}${cab.admissao ? ` · admissão ${cab.admissao.split("-").reverse().join("/")}` : ""}${cab.cargo ? ` · ${cab.cargo}` : ""}`, m, normal, 8);
    y -= 11;
    texto(`${cab.empresa}${cab.documentoDaEmpresa ? ` · ${cab.documentoDaEmpresa}` : ""}`, m, normal, 8, cinza);
    y -= 16;
    texto("Código", m, negrito);
    texto("Rubrica", xNome, negrito);
    texto("Tipo", xTipo, negrito);
    colunas.forEach((c, i) => direita(c.titulo, xValores + (i + 1) * larguraDaColuna, negrito));
    y -= 4;
    page.drawLine({ start: { x: m, y }, end: { x: largura - m, y }, thickness: 0.5, color: cinza });
    y -= 9;
  };
  cabecalho();
  const linha = (l: LinhaDaFicha, fonte = normal) => {
    if (y < m + 20) {
      page = pdf.addPage([largura, altura]);
      y = altura - m;
      cabecalho();
    }
    const nome = l.nome;
    if (l.codigo) texto(l.codigo, m, fonte);
    let corte = nome;
    while (normal.widthOfTextAtSize(limpo(corte), tamanho) > larguraDoNome - 4 && corte.length > 4) corte = corte.slice(0, -1);
    texto(corte === nome ? nome : `${corte}.`, xNome, fonte);
    texto(tituloDoTipo(l.tipo), xTipo, fonte);
    colunas.forEach((c, i) => {
      const v = c.chave === "TOTAL" ? l.total : l.valores[c.chave];
      if (v != null) direita(NUM.format(v), xValores + (i + 1) * larguraDaColuna, fonte);
    });
    y -= tamanho + 3;
  };
  for (const l of f.rubricas) linha(l);
  y -= 2;
  page.drawLine({ start: { x: m, y: y + tamanho }, end: { x: largura - m, y: y + tamanho }, thickness: 0.5, color: cinza });
  for (const l of f.totais) linha(l, l.chave === "liquido" ? negrito : normal);
  y -= 4;
  linha({ chave: "liquidoPago", nome: "Líquido pago no ano (com os recibos de férias)", codigo: null, tipo: "TOTAL", valores: {}, total: f.liquidoPago }, negrito);
  if (f.colunas.some((c) => c.informativa)) {
    y -= 11;
    texto("* Férias (recibo): as férias gozadas já entram na folha do mês; a coluna é informativa e fica fora do total das rubricas.", m, normal, 6.5, cinza);
  }
  return pdf.save();
}
