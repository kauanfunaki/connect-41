import "server-only";

// A consulta de pagamentos do SISPAG em PDF ("consulta de pagamentos, transferências e Pix"). Não existe no
// Concilia BPO: foi acrescentada no contabil-core (`leitura_sispag.py`, ADR-020, revisão de 08/12/2026, commit
// `1f8ca9f`) porque o time recebe a consulta assim, e é portada daqui (09/12/2026).
//
// A tabela é lida pela POSIÇÃO das palavras. Cada pagamento é ancorado na linha que tem data, valor e status;
// nome e tipo que quebram em duas ou três linhas ficam acima e abaixo da âncora e vão para a âncora mais próxima.
// As colunas de texto se separam pelo x dos títulos ("CPF/CNPJ", "tipo", "referência"). A leitura só vale se
// bater com o rodapé do próprio arquivo ("total R$ … N pagamentos"), em quantidade E em centavos: sem rodapé, ou
// com diferença, o arquivo é recusado.

import { caracteresDoPdf } from "../pdf/caracteres";
import { extrairPalavras, extrairTexto, type Palavra } from "../pdf/plumber";
import { paymentFamily } from "./classify";
import { formatMoney, parseDate, parseMoney, toCents } from "./money";
import { isDone } from "./sispagReport";
import { normalizeText } from "./text";
import type { SispagPayment, SispagReport } from "./tipos";

const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const VALOR = /^-?\d{1,3}(\.\d{3})*,\d{2}$/;
const PALAVRA = /^\p{L}+$/u;
const TOTAL = /\btotal\s+R\$\s*(-?[\d.]+,\d{2})\s+(\d+)\s+pagamentos?\b/i;
const CABECALHO_DA_CONTA = /^(.+?)\s+CNPJ\s+([\d./-]+)\s+ag[eê]ncia\s+(\d+)\s+conta\s+([\d-]+)/i;
const PERIODO = /per[ií]odo:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/i;
const NAO_E_CONSULTA =
  "Este PDF não é a consulta de pagamentos do SISPAG: não achei a tabela com favorecido, CPF/CNPJ, tipo de pagamento, data, valor e status.";

type Linha = { top: number; palavras: Palavra[] };

function linhasPorPosicao(palavras: Palavra[]): Linha[] {
  const ordenadas = [...palavras].sort((a, b) => Math.round(a.top) - Math.round(b.top) || a.x0 - b.x0);
  const linhas: Linha[] = [];
  for (const w of ordenadas) {
    const ultima = linhas[linhas.length - 1];
    if (ultima && Math.abs(ultima.top - w.top) <= 2.5) ultima.palavras.push(w);
    else linhas.push({ top: w.top, palavras: [w] });
  }
  return linhas.map((l) => ({ top: l.top, palavras: [...l.palavras].sort((a, b) => a.x0 - b.x0) }));
}

const texto = (ws: Palavra[]) => ws.map((w) => w.text).join(" ");

/** O x onde começam CPF/CNPJ, tipo e referência, pelos títulos da tabela. */
function bordasDasColunas(linhas: Linha[], i: number): [number, number, number] | null {
  const xs: Record<string, number> = {};
  for (const w of linhas[i].palavras) {
    const t = normalizeText(w.text);
    if (t.startsWith("cpf")) xs.documento = w.x0;
    else if (t === "tipo") xs.tipo = w.x0;
  }
  for (const l of linhas.slice(Math.max(0, i - 2), i + 2)) {
    for (const w of l.palavras) if (normalizeText(w.text).startsWith("referencia")) xs.referencia = w.x0;
  }
  if (xs.documento === undefined || xs.tipo === undefined || xs.referencia === undefined) return null;
  return [xs.documento - 3, xs.tipo - 3, xs.referencia - 3];
}

type Ancora = { top: number; data: string; valor: string; status: string; pedacos: [number, Palavra][] };

export async function lerConsultaSispagPdf(bytes: Uint8Array, fileName: string): Promise<SispagReport> {
  let paginas;
  try {
    paginas = await caracteresDoPdf(bytes, { maxPaginas: 200 });
  } catch {
    throw new Error("Não foi possível abrir o PDF da consulta de pagamentos do SISPAG.");
  }
  let company = "";
  let cnpj = "";
  let account = "";
  let period: SispagReport["period"] = null;
  const primeira = paginas[0] ? extrairTexto(paginas[0].caracteres) : "";
  for (const linha of primeira.split(/\r?\n/).slice(0, 6)) {
    const m = CABECALHO_DA_CONTA.exec(linha.trim());
    if (m) {
      company = m[1].trim();
      cnpj = m[2];
      account = `${m[3]} / ${m[4]}`;
    }
    const p = PERIODO.exec(linha);
    if (p) {
      const start = parseDate(p[1]);
      const end = parseDate(p[2]);
      if (start && end) period = { start, end };
    }
  }

  let bordas: [number, number, number] | null = null;
  let rodape: { total: number; quantidade: number } | null = null;
  const registros: (Ancora & { favorecido: string; documento: string; tipo: string; referencia: string })[] = [];
  for (const pagina of paginas) {
    if (rodape) break;
    const linhas = linhasPorPosicao(extrairPalavras(pagina.caracteres));
    let inicioDaTabela = 0;
    for (let i = 0; i < linhas.length; i++) {
      const titulo = normalizeText(texto(linhas[i].palavras));
      if (titulo.includes("favorecido") && titulo.includes("cpf")) {
        bordas = bordasDasColunas(linhas, i) ?? bordas;
        inicioDaTabela = i + 1;
        break;
      }
    }
    if (!bordas) continue;
    const corpo: Linha[] = [];
    for (const l of linhas.slice(inicioDaTabela)) {
      const t = texto(l.palavras);
      const m = TOTAL.exec(t);
      if (m) {
        rodape = { total: parseMoney(m[1]) ?? NaN, quantidade: Number(m[2]) };
        break;
      }
      if (normalizeText(t).startsWith("em caso de")) break;
      if (normalizeText(t) === "empresa pagamento") continue;
      corpo.push(l);
    }
    const ancoras: Ancora[] = [];
    for (const { top, palavras: ws } of corpo) {
      const i = ws.findIndex((w) => DATA.test(w.text));
      if (i >= 0 && i + 2 < ws.length && VALOR.test(ws[i + 1].text) && PALAVRA.test(ws[i + 2].text)) {
        ancoras.push({ top, data: ws[i].text, valor: ws[i + 1].text, status: texto(ws.slice(i + 2)), pedacos: ws.slice(0, i).map((w) => [top, w]) });
      }
    }
    const topos = new Set(ancoras.map((a) => a.top));
    for (const { top, palavras: ws } of corpo) {
      if (topos.has(top)) continue;
      if (!ancoras.length) throw new Error(NAO_E_CONSULTA);
      const perto = ancoras.reduce((a, b) => (Math.abs(b.top - top) < Math.abs(a.top - top) ? b : a));
      perto.pedacos.push(...ws.map((w): [number, Palavra] => [top, w]));
    }
    for (const a of ancoras) {
      const campos = { favorecido: [] as string[], documento: [] as string[], tipo: [] as string[], referencia: [] as string[] };
      for (const [, w] of [...a.pedacos].sort((p, q) => p[0] - q[0] || p[1].x0 - q[1].x0)) {
        if (w.x0 < bordas[0]) campos.favorecido.push(w.text);
        else if (w.x0 < bordas[1]) campos.documento.push(w.text);
        else if (w.x0 < bordas[2]) campos.tipo.push(w.text);
        else campos.referencia.push(w.text);
      }
      registros.push({ ...a, favorecido: campos.favorecido.join(" "), documento: campos.documento.join(" "), tipo: campos.tipo.join(" "), referencia: campos.referencia.join(" ") });
    }
  }

  if (!bordas || !registros.length) throw new Error(NAO_E_CONSULTA);
  const payments: SispagPayment[] = registros.map((r, n) => {
    const date = parseDate(r.data);
    const valor = parseMoney(r.valor);
    if (!date || valor === null) throw new Error(NAO_E_CONSULTA);
    return {
      id: `P${n + 1}`, row: n + 1, payee: r.favorecido, document: r.documento, type: r.tipo,
      reference: r.referencia === "" || r.referencia === "-" ? "" : r.referencia, date, amount: Math.abs(valor), status: r.status,
      done: isDone(r.status), family: paymentFamily(r.tipo),
    };
  });
  const soma = payments.reduce((s, p) => s + toCents(p.amount), 0);
  if (!rodape) {
    throw new Error("Li o PDF da consulta SISPAG, mas não achei o rodapé com o total e a quantidade de pagamentos para conferir a leitura. Envie a consulta em Excel.");
  }
  if (rodape.quantidade !== payments.length || toCents(rodape.total) !== soma) {
    throw new Error(
      `A leitura do PDF da consulta SISPAG não conferiu com o rodapé do arquivo (${rodape.quantidade} pagamentos, ${formatMoney(rodape.total)}): li ${payments.length} ` +
        `pagamentos somando ${formatMoney(soma / 100)}. Para não conferir com dados errados, envie a consulta em Excel (.xls ou .xlsx).`,
    );
  }
  if (!period) {
    const datas = payments.map((p) => p.date).sort();
    period = { start: datas[0], end: datas[datas.length - 1] };
  }
  return { fileName, company, cnpj, account, modality: "", period, payments, fileTotal: rodape.total, warnings: [] };
}
