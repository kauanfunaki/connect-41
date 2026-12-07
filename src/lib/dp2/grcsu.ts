// Contribuição sindical urbana: a patronal e as guias GRCSU (30/11/2026,
// funcionalidade-774).
//
// - Patronal (CLT art. 580, III): sobre o capital social da empresa, pela
//   tabela progressiva da confederação (faixas de capital com alíquota e
//   parcela a adicionar, e a contribuição mínima). Desde a Lei 13.467/2017
//   só recolhe quem opta (art. 587), em janeiro.
// - Empregados (arts. 582 e 583): o desconto do mês da convenção de quem
//   autorizou (rubrica 059), recolhido até o fim do mês seguinte, com a
//   relação nominal dos contribuintes.
// - Avulsa: o valor informado, fora da folha (atraso, outro exercício).
//
// A guia com código de barras é emitida no site da Caixa (GRCSU); o PDF daqui
// traz os dados para a emissão e a relação que acompanha a guia.
//
// Puro, sem banco (o PDF sai em memória).

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { r2 } from "@/lib/rescisao/constantes";
import { lerNumero } from "./entrada";

// ─── Tabela da contribuição patronal ────────────────────────────────────────

/** Uma faixa de capital: até `ate` (nulo = acima da anterior), capital × alíquota % + parcela. */
export type FaixaPatronal = { ate: number | null; aliquota: number; parcela: number };

/**
 * Lê a tabela digitada, uma faixa por linha: "até; alíquota %; parcela a
 * adicionar" (ex.: "46.143,00; 0,8; 0,00"). A última faixa fica sem limite
 * ("acima" ou vazio). Os limites sobem de uma faixa para a outra.
 */
export function lerTabelaPatronal(bruto: string): { ok: true; faixas: FaixaPatronal[] } | { ok: false; erro: string } {
  const linhas = bruto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length === 0) return { ok: false, erro: "Informe ao menos uma faixa: até; alíquota; parcela a adicionar." };
  const faixas: FaixaPatronal[] = [];
  for (const [i, linha] of linhas.entries()) {
    const partes = linha.split(";").map((p) => p.trim());
    if (partes.length !== 3) return { ok: false, erro: `Linha ${i + 1}: use "até; alíquota; parcela a adicionar".` };
    const [ateTxt, aliqTxt, parcelaTxt] = partes;
    const aberta = !ateTxt || /^acima$/i.test(ateTxt);
    const ate = aberta ? null : lerNumero(ateTxt);
    const aliquota = lerNumero(aliqTxt) ?? 0;
    const parcela = lerNumero(parcelaTxt) ?? 0;
    if (!aberta && (ate === null || ate <= 0)) return { ok: false, erro: `Linha ${i + 1}: o limite de capital tem de ser um valor (ou "acima" na última).` };
    if (aliquota < 0 || aliquota > 10) return { ok: false, erro: `Linha ${i + 1}: a alíquota vai de 0% a 10%.` };
    if (parcela < 0) return { ok: false, erro: `Linha ${i + 1}: a parcela a adicionar não pode ser negativa.` };
    if (aliquota === 0 && parcela === 0) return { ok: false, erro: `Linha ${i + 1}: informe a alíquota, a parcela ou as duas.` };
    if (aberta && i !== linhas.length - 1) return { ok: false, erro: `Linha ${i + 1}: só a última faixa fica sem limite.` };
    const anterior = faixas.at(-1);
    if (ate !== null && anterior?.ate != null && ate <= anterior.ate) return { ok: false, erro: `Linha ${i + 1}: o limite tem de ser maior que o da faixa de cima.` };
    faixas.push({ ate: ate === null ? null : r2(ate), aliquota, parcela: r2(parcela) });
  }
  return { ok: true, faixas };
}

export function faixasGravadas(bruto: unknown): FaixaPatronal[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.filter((f): f is FaixaPatronal => !!f && typeof f === "object" && typeof (f as FaixaPatronal).aliquota === "number" && typeof (f as FaixaPatronal).parcela === "number");
}

/** A tabela de volta ao texto do formulário. */
export function textoDaTabela(faixas: readonly FaixaPatronal[]): string {
  const n = (v: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v);
  return faixas.map((f) => `${f.ate === null ? "acima" : n(f.ate)}; ${n(f.aliquota)}; ${n(f.parcela)}`).join("\n");
}

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (v: number) => REAIS.format(v);

export type ContribuicaoPatronal = { faixa: number; valor: number; memoria: string };

/** A contribuição patronal do capital pela tabela: capital × alíquota + parcela, nunca abaixo da mínima. */
export function contribuicaoPatronal(capital: number, faixas: readonly FaixaPatronal[], minimo: number | null): ContribuicaoPatronal | null {
  if (!(capital > 0) || faixas.length === 0) return null;
  const i = faixas.findIndex((f) => f.ate === null || capital <= f.ate);
  const idx = i >= 0 ? i : faixas.length - 1;
  const f = faixas[idx];
  const calculado = r2((capital * f.aliquota) / 100 + f.parcela);
  const conta = f.aliquota > 0 ? `${reais(capital)} × ${String(f.aliquota).replace(".", ",")}%${f.parcela ? ` + ${reais(f.parcela)}` : ""} = ${reais(calculado)}` : `valor fixo da faixa ${reais(f.parcela)}`;
  if (minimo && calculado < minimo) return { faixa: idx + 1, valor: r2(minimo), memoria: `Faixa ${idx + 1}: ${conta}; abaixo da mínima, vale a contribuição mínima de ${reais(minimo)}` };
  return { faixa: idx + 1, valor: calculado, memoria: `Faixa ${idx + 1}: ${conta}` };
}

// ─── Vencimentos ────────────────────────────────────────────────────────────

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Empregados: até o último dia do mês seguinte ao do desconto (art. 583). */
export function vencimentoDosEmpregados(ano: number, mes: number): string {
  return iso(new Date(Date.UTC(ano, mes + 1, 0)));
}

/** Patronal: até 31 de janeiro do exercício (art. 587). */
export function vencimentoPatronal(ano: number): string {
  return `${ano}-01-31`;
}

// ─── Relação dos empregados ─────────────────────────────────────────────────

export type ContribuinteDaRelacao = { nome: string; cpf: string | null; remuneracao: number; valor: number };

export type GrupoDaGuia = { sindicato: string; cnpj: string | null; contribuintes: ContribuinteDaRelacao[]; total: number };

/** Os empregados com a contribuição descontada, separados pelo sindicato da categoria. */
export function relacaoPorSindicato(
  linhas: readonly { sindicato: string | null; cnpj: string | null; nome: string; cpf: string | null; remuneracao: number; valor: number }[]
): GrupoDaGuia[] {
  const grupos = new Map<string, GrupoDaGuia>();
  for (const l of linhas) {
    if (!(l.valor > 0)) continue;
    const chave = `${l.cnpj ?? ""}|${l.sindicato ?? ""}`;
    const g = grupos.get(chave) ?? { sindicato: l.sindicato || "Sindicato da categoria (informe na convenção)", cnpj: l.cnpj, contribuintes: [], total: 0 };
    g.contribuintes.push({ nome: l.nome, cpf: l.cpf, remuneracao: r2(l.remuneracao), valor: r2(l.valor) });
    g.total = r2(g.total + l.valor);
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, contribuintes: g.contribuintes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }))
    .sort((a, b) => a.sindicato.localeCompare(b.sindicato, "pt-BR"));
}

// ─── Avulsa ─────────────────────────────────────────────────────────────────

export type GuiaAvulsa = { tipo: "EMPREGADOS" | "PATRONAL"; referencia: string; valor: number; vencimento: string };

export function lerAvulsa(e: { tipo: string; referencia: string; valor: string; vencimento: string }): { ok: true; guia: GuiaAvulsa } | { ok: false; erro: string } {
  const tipo = e.tipo === "PATRONAL" ? "PATRONAL" : e.tipo === "EMPREGADOS" ? "EMPREGADOS" : null;
  if (!tipo) return { ok: false, erro: "Escolha se a guia é dos empregados ou patronal." };
  const referencia = e.referencia.trim().slice(0, 60);
  if (!referencia) return { ok: false, erro: "Informe a referência (ex.: exercício de 2026 ou 03/2027)." };
  const valor = lerNumero(e.valor);
  if (valor === null || valor <= 0) return { ok: false, erro: "Informe o valor da guia." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.vencimento)) return { ok: false, erro: "Informe o vencimento." };
  return { ok: true, guia: { tipo, referencia, valor: r2(valor), vencimento: e.vencimento } };
}

// ─── PDF ────────────────────────────────────────────────────────────────────

export type DadosDaGrcsu = {
  tipo: "EMPREGADOS" | "PATRONAL";
  avulsa: boolean;
  empresa: string;
  documentoDaEmpresa: string | null;
  entidade: { nome: string; cnpj: string | null; codigoSindical: string | null };
  referencia: string;
  vencimento: string;
  valor: number;
  /** Patronal: o capital e a conta. */
  capital?: { valor: number; memoria: string } | null;
  /** Empregados: a relação nominal. */
  contribuintes?: readonly ContribuinteDaRelacao[];
};

const limpo = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/[×]/g, "x").replace(/[^\x20-\x7E -ÿ]/g, "");
const dataBr = (d: string) => d.split("-").reverse().join("/");

/** Os dados da GRCSU para emitir no site da Caixa, uma guia por página, com a relação nominal dos empregados. */
export async function pdfDaGrcsu(guias: readonly DadosDaGrcsu[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = rgb(0.08, 0.1, 0.16);
  const cinza = rgb(0.45, 0.47, 0.52);
  const largura = 595.28;
  const altura = 841.89;
  const m = 40;
  for (const g of guias) {
    let page = pdf.addPage([largura, altura]);
    let y = altura - m;
    const escrever = (t: string, x: number, tamanho = 10, fonte = normal, c = cor) => page.drawText(limpo(t), { x, y, size: tamanho, font: fonte, color: c });
    const direita = (t: string, xFim: number, tamanho = 10, fonte = normal) => page.drawText(limpo(t), { x: xFim - fonte.widthOfTextAtSize(limpo(t), tamanho), y, size: tamanho, font: fonte, color: cor });
    escrever("GRCSU - Guia de Recolhimento da Contribuição Sindical Urbana", m, 13, negrito);
    y -= 16;
    escrever(`Dados para emissão no site da Caixa · ${g.tipo === "PATRONAL" ? "Patronal" : "Empregados"}${g.avulsa ? " (avulsa)" : ""}`, m, 9, normal, cinza);
    y -= 28;
    const campo = (rotulo: string, valor: string) => {
      escrever(rotulo, m, 9, normal, cinza);
      escrever(valor, m + 150, 10, negrito);
      y -= 16;
    };
    campo("Entidade sindical", g.entidade.nome);
    if (g.entidade.cnpj) campo("CNPJ da entidade", g.entidade.cnpj);
    if (g.entidade.codigoSindical) campo("Código sindical", g.entidade.codigoSindical);
    y -= 6;
    campo("Contribuinte", g.empresa);
    if (g.documentoDaEmpresa) campo("CNPJ/CPF", g.documentoDaEmpresa);
    campo(g.tipo === "PATRONAL" ? "Exercício" : "Competência", g.referencia);
    campo("Vencimento", dataBr(g.vencimento));
    if (g.capital) campo("Capital social", reais(g.capital.valor));
    campo("Valor a recolher", reais(g.valor));
    if (g.contribuintes?.length) campo("Contribuintes", String(g.contribuintes.length));
    if (g.capital) {
      y -= 4;
      escrever(g.capital.memoria, m, 9, normal, cinza);
      y -= 16;
    }
    if (g.contribuintes?.length) {
      y -= 12;
      escrever("Relação nominal dos empregados contribuintes (CLT art. 583)", m, 11, negrito);
      y -= 18;
      const cabecalho = () => {
        escrever("Empregado", m, 9, negrito);
        escrever("CPF", m + 270, 9, negrito);
        direita("Remuneração", largura - m - 90, 9, negrito);
        direita("Contribuição", largura - m, 9, negrito);
        y -= 14;
      };
      cabecalho();
      for (const c of g.contribuintes) {
        if (y < m + 40) {
          page = pdf.addPage([largura, altura]);
          y = altura - m;
          cabecalho();
        }
        escrever(c.nome.slice(0, 48), m, 9);
        if (c.cpf) escrever(c.cpf, m + 270, 9);
        direita(reais(c.remuneracao), largura - m - 90, 9);
        direita(reais(c.valor), largura - m, 9);
        y -= 13;
      }
      page.drawLine({ start: { x: m, y: y + 8 }, end: { x: largura - m, y: y + 8 }, thickness: 0.5, color: cinza });
      y -= 6;
      escrever("Total", m, 10, negrito);
      direita(reais(g.valor), largura - m, 10, negrito);
      y -= 20;
    }
    y -= 10;
    for (const linha of [
      "Emita o boleto com código de barras em caixa.gov.br (Contribuição Sindical - GRCSU) com estes dados.",
      g.tipo === "EMPREGADOS"
        ? "Envie a relação nominal à entidade sindical junto com a guia paga."
        : "Desde a Lei 13.467/2017, a contribuição patronal é recolhida só pela empresa que opta (CLT art. 587).",
    ]) {
      escrever(linha, m, 8, normal, cinza);
      y -= 12;
    }
  }
  if (pdf.getPageCount() === 0) pdf.addPage([largura, altura]);
  return pdf.save();
}
