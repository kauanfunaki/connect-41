// O PDF do Resumo do Controle interno (02/12/2026, melhoria-956, decisão 13).
//
// Desde 04/12/2026 (MEL-1052, alternativa B dos Ajustes Gerais 2) é um painel
// em páginas deitadas, uma por público:
// 1. a diretoria: três números comparados com o período anterior, três frases
//    montadas deles por regra fixa (sem IA) e as entregas no tempo;
// 2. a coordenação e o time: a tabela por pessoa e o fluxo de agora (com uma
//    pessoa escolhida, os números dela e o GitHub como contexto);
// 3. em diante, a lista enxuta para conferir: id, título, situação,
//    responsável e data, uma linha por item, agrupada como no Resumo. O PR e o
//    commit ficam no Excel.
//
// O que se escreve sai de funções puras e testadas (`destaquesDoPdf`,
// `gruposDaLista`); `pdfDoResumo` só desenha, com o pdf-lib que os documentos
// do DP já usam.
//
// Fonte: Helvetica, com hierarquia de tamanhos e pesos. A do Connect (IBM Plex
// Sans e Space Grotesk) pediria o @pdf-lib/fontkit (4,3 MB descompactado) e
// arquivos .ttf estáticos no repositório — os do app são woff2 variáveis, que o
// fontkit do pdf-lib não recorta bem —, lidos em tempo de execução, com uns
// 30 a 60 KB a mais em cada PDF. Para um relatório interno não compensa; o que
// a Helvetica (WinAnsi) não desenha vira o equivalente simples.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { TYPE_LABELS } from "@/lib/github/types";
import { formatarNumero, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import type { PessoaNasEntregas } from "./entregas";
import type { GrupoDoRitmo } from "./ritmo";
import type { ItemParaResumo, PeriodoDoResumo, ResumoDoPeriodo } from "./resumo";
import { cartoesDeEntrega, cartoesDoFluxo, type FluxoAgora, type NumerosDeEntrega } from "./resumoPorPessoa";
import { CORES_DA_SITUACAO } from "./cores";
import { PESO_DO_TAMANHO, SITUACOES, idCurtoDoItem } from "./regras";

export type GithubDoPdf = { login: string | null; diasComAtividade: number; COMMIT: number; PULL_REQUEST: number; REVIEW: number } | null;

export type DadosDoPdf = {
  periodo: PeriodoDoResumo;
  /** "Semana de 30/11 a 06/12/2026". */
  nomeDoPeriodo: string;
  pessoa: string | null;
  geradoEm: Date;
  /** Hoje, "AAAA-MM-DD", para o prazo vencido. */
  hoje: string;
  numeros: NumerosDeEntrega;
  /** O período anterior, para a comparação da página 1; null sem ele. */
  anterior: { nome: string; numeros: NumerosDeEntrega } | null;
  fluxo: FluxoAgora;
  /** A tabela por pessoa, só com "Todas". */
  porPessoa: PessoaNasEntregas[];
  /** O GitHub da pessoa escolhida; undefined quando não se mostra. */
  github?: GithubDoPdf;
  resumo: ResumoDoPeriodo;
  /** As entregas no tempo (o ritmo do Resumo); null no dia. */
  ritmo: GrupoDoRitmo[] | null;
};

const DIA_MS = 86400000;
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const quem = (i: ItemParaResumo) => i.assigneeName ?? "Sem responsável";
const n0 = (n: number) => formatarNumero(n, 0);
const dias = (n: number | null) => (n === null ? "—" : `${formatarNumero(n, 1)} ${n === 1 ? "dia" : "dias"}`);
const plural = (n: number, um: string, varios: string) => `${n0(n)} ${n === 1 ? um : varios}`;
/** "o período anterior" no nome do período: "a semana anterior", "o mês anterior". */
const ANTERIOR: Record<PeriodoDoResumo, string> = { dia: "o dia anterior", semana: "a semana anterior", mes: "o mês anterior", ano: "o ano anterior" };
const NO_ANTERIOR: Record<PeriodoDoResumo, string> = { dia: "no dia anterior", semana: "na semana anterior", mes: "no mês anterior", ano: "no ano anterior" };
const POR_GRUPO: Record<PeriodoDoResumo, string> = { dia: "", semana: "por dia", mes: "por semana", ano: "por mês" };

export type Tom = "bom" | "ruim" | "neutro";
export type NumeroDoPdf = { rotulo: string; valor: string; detalhe: string; tom: Tom };
export type FraseDoPdf = { texto: string; tom: Tom };

/** O sistema com mais itens concluídos no período (empate pelo nome), e quantos; null sem concluído com sistema. */
export function sistemaQueMaisEntregou(r: ResumoDoPeriodo): { nome: string; concluidos: number } | null {
  const conta = new Map<string, number>();
  for (const i of r.concluidos) if (i.systemName && i.systemName !== "Sem sistema") conta.set(i.systemName, (conta.get(i.systemName) ?? 0) + 1);
  const [nome, concluidos] = [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))[0] ?? [];
  return nome ? { nome, concluidos: concluidos! } : null;
}

/** Os itens do período em aberto com o prazo vencido, do mais antigo para o mais novo. */
export function vencidosDoPeriodo(r: ResumoDoPeriodo, hoje: string): ItemParaResumo[] {
  return [...r.emAndamento, ...r.planejados]
    .filter((i) => i.dueDate && i.dueDate < hoje)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || a.title.localeCompare(b.title, "pt-BR"));
}

/**
 * A página 1: os três números (entregas, tempo de entrega e chamados no
 * prazo), cada um comparado com o período anterior, e as três frases, por
 * regra fixa. Mais entregas e ciclo menor são bons; prazo vencido é ruim.
 */
export function destaquesDoPdf(d: Pick<DadosDoPdf, "periodo" | "numeros" | "anterior" | "resumo" | "hoje">): { numeros: NumeroDoPdf[]; frases: FraseDoPdf[] } {
  const n = d.numeros, a = d.anterior?.numeros ?? null;
  const dif = a ? n.entregas - a.entregas : null;
  const entregas: NumeroDoPdf = {
    rotulo: "Entregas", valor: n0(n.entregas),
    detalhe: dif === null ? plural(n.validadas, "validada", "validadas") : dif === 0 ? `o mesmo que ${ANTERIOR[d.periodo]}` : `${n0(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"} que ${ANTERIOR[d.periodo]}`,
    tom: dif === null || dif === 0 ? "neutro" : dif > 0 ? "bom" : "ruim",
  };
  const ciclo = n.cicloMedianoDias, cicloAntes = a?.cicloMedianoDias ?? null;
  const tempo: NumeroDoPdf = {
    rotulo: "Tempo de entrega", valor: dias(ciclo),
    detalhe: cicloAntes === null || ciclo === null ? "mediana, do Em andamento ao Concluído" : `era ${dias(cicloAntes)} ${NO_ANTERIOR[d.periodo]}`,
    tom: cicloAntes === null || ciclo === null || ciclo === cicloAntes ? "neutro" : ciclo < cicloAntes ? "bom" : "ruim",
  };
  const pct = n.chamados ? Math.round((n.chamadosNoPrazo / n.chamados) * 100) : null;
  const chamados: NumeroDoPdf = {
    rotulo: "Chamados no prazo", valor: pct === null ? "—" : `${pct}%`,
    detalhe: n.chamados ? `${n0(n.chamadosNoPrazo)} de ${plural(n.chamados, "chamado", "chamados")}` : "nenhum chamado resolvido",
    tom: pct === null ? "neutro" : pct >= 80 ? "bom" : pct < 60 ? "ruim" : "neutro",
  };

  const frases: FraseDoPdf[] = [];
  // 1. O que saiu, e onde mais.
  const maior = sistemaQueMaisEntregou(d.resumo);
  if (!n.entregas) frases.push({ texto: "Nenhum item foi entregue neste período.", tom: "neutro" });
  else {
    const comparado = dif === null ? "" : dif === 0 ? `, o mesmo que ${ANTERIOR[d.periodo]}` : `, ${n0(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"} que ${ANTERIOR[d.periodo]}`;
    // A parte do sistema conta sobre a lista de concluídos do Resumo, de onde ela sai.
    const daLista = d.resumo.concluidos.length;
    const onde = !maior || daLista < 2 ? "" : maior.concluidos >= daLista ? `, todos no ${maior.nome}` : `; ${n0(maior.concluidos)} deles no ${maior.nome}`;
    frases.push({ texto: `Entregamos ${plural(n.entregas, "item", "itens")}${comparado}${onde}.`, tom: dif !== null && dif < 0 ? "ruim" : "bom" });
  }
  // 2. Quanto tempo leva.
  if (ciclo !== null) {
    frases.push({
      texto: `Do começo à entrega, um item leva ${dias(ciclo)}${cicloAntes !== null && cicloAntes !== ciclo ? `; ${NO_ANTERIOR[d.periodo]} eram ${dias(cicloAntes)}` : ""}.`,
      tom: tempo.tom === "ruim" ? "ruim" : "bom",
    });
  } else frases.push({ texto: "Sem ciclo medido: nenhum item passou do Em andamento ao Concluído no período.", tom: "neutro" });
  // 3. O que está atrasado.
  const vencidos = vencidosDoPeriodo(d.resumo, d.hoje);
  if (!vencidos.length) frases.push({ texto: "Nenhum item do período está com o prazo vencido.", tom: "bom" });
  else {
    const v = vencidos[0], haDias = Math.round((Date.parse(`${d.hoje}T00:00:00Z`) - Date.parse(`${v.dueDate}T00:00:00Z`)) / DIA_MS);
    frases.push({ texto: `${plural(vencidos.length, "item passou", "itens passaram")} do prazo; o mais antigo há ${plural(haDias, "dia", "dias")} (${v.title}).`, tom: "ruim" });
  }
  return { numeros: [entregas, tempo, chamados], frases };
}

export type LinhaDaLista = { id: string; titulo: string; situacao: keyof typeof SITUACOES; responsavel: string; data: string };
export type GrupoDaLista = { titulo: string; quantos: number; data: string; linhas: LinhaDaLista[] };

/** A lista enxuta (páginas 3 em diante): os quatro grupos do Resumo, uma linha por item. */
export function gruposDaLista(r: ResumoDoPeriodo): GrupoDaLista[] {
  const linha = (i: ItemParaResumo, data: string): LinhaDaLista => ({ id: idCurtoDoItem(i), titulo: i.title, situacao: i.status, responsavel: quem(i), data });
  return [
    { titulo: "Concluídos no período", data: "concluído em", linhas: r.concluidos.map((i) => linha(i, formatInstantDate(i.em))) },
    { titulo: "Em andamento agora", data: "prazo", linhas: r.emAndamento.map((i) => linha(i, i.dueDate ? br(i.dueDate) : "—")) },
    { titulo: "Planejados", data: "prazo", linhas: r.planejados.map((i) => linha(i, i.dueDate ? br(i.dueDate) : "—")) },
    { titulo: "Cancelados no período", data: "cancelado em", linhas: r.cancelados.map((i) => linha(i, formatInstantDate(i.em))) },
  ].map((g) => ({ ...g, quantos: g.linhas.length }));
}

/** O que a Helvetica padrão (WinAnsi) não desenha vira o equivalente simples. */
export const textoParaPdf = (t: string) =>
  t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

// ─── O desenho ───────────────────────────────────────────────────────────

const A4_DEITADO: [number, number] = [841.89, 595.28];
const MARGEM = 36;
const COR = {
  tinta: rgb(0.06, 0.1, 0.2), // #0F1A33
  secundaria: rgb(0.24, 0.29, 0.4), // #3D4A66
  apagada: rgb(0.34, 0.38, 0.49), // #56627C
  linha: rgb(0.86, 0.89, 0.96), // #DBE3F4
  fundo: rgb(0.96, 0.97, 0.99), // #F4F7FD
  marca: rgb(0.12, 0.37, 0.92), // #1F5EEA
  bom: rgb(0.12, 0.5, 0.29), // #1E8049
  ruim: rgb(0.79, 0.23, 0.31), // #C93A50
};
const COR_DO_TOM: Record<Tom, RGB> = { bom: COR.bom, ruim: COR.ruim, neutro: COR.apagada };
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

type Fontes = { normal: PDFFont; negrito: PDFFont };

/** O texto cortado com "..." para caber na largura. */
function cortar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string {
  const t = textoParaPdf(texto);
  if (fonte.widthOfTextAtSize(t, tamanho) <= largura) return t;
  let fim = t.length;
  while (fim > 0 && fonte.widthOfTextAtSize(`${t.slice(0, fim).trimEnd()}...`, tamanho) > largura) fim--;
  return `${t.slice(0, fim).trimEnd()}...`;
}

/** O texto em linhas que cabem na largura. */
function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  let linha = "";
  for (const palavra of textoParaPdf(texto).split(/\s+/)) {
    const tenta = linha ? `${linha} ${palavra}` : palavra;
    if (linha && fonte.widthOfTextAtSize(tenta, tamanho) > largura) { linhas.push(linha); linha = palavra; } else linha = tenta;
  }
  if (linha) linhas.push(linha);
  return linhas;
}

class Desenho {
  readonly pdf: PDFDocument;
  readonly f: Fontes;
  pagina!: PDFPage;
  y = 0;
  readonly largura = A4_DEITADO[0] - 2 * MARGEM;
  private rodapes = new Map<PDFPage, string>();
  constructor(pdf: PDFDocument, f: Fontes, private readonly geradoEm: Date) { this.pdf = pdf; this.f = f; }

  /** Uma página nova, com o topo (marca, título, subtítulo) e a nota do rodapé. */
  nova(titulo: string, subtitulo: string, rodape: string) {
    this.pagina = this.pdf.addPage(A4_DEITADO);
    this.rodapes.set(this.pagina, rodape);
    let y = A4_DEITADO[1] - MARGEM;
    this.pagina.drawRectangle({ x: MARGEM, y: y - 7, width: 8, height: 8, color: COR.marca });
    this.texto("CONNECT · CONTROLE INTERNO", MARGEM + 13, y - 6, 7.5, this.f.negrito, COR.marca);
    y -= 30;
    this.texto(cortar(titulo, this.f.negrito, 20, this.largura - 90), MARGEM, y, 20, this.f.negrito, COR.tinta);
    y -= 17;
    this.texto(cortar(subtitulo, this.f.normal, 10, this.largura), MARGEM, y, 10, this.f.normal, COR.apagada);
    this.y = y - 22;
  }

  texto(t: string, x: number, y: number, tamanho: number, fonte: PDFFont, cor: RGB = COR.tinta) {
    this.pagina.drawText(textoParaPdf(t), { x, y, size: tamanho, font: fonte, color: cor });
  }
  textoADireita(t: string, xDireito: number, y: number, tamanho: number, fonte: PDFFont, cor: RGB = COR.tinta) {
    const s = textoParaPdf(t);
    this.pagina.drawText(s, { x: xDireito - fonte.widthOfTextAtSize(s, tamanho), y, size: tamanho, font: fonte, color: cor });
  }
  caixa(x: number, y: number, largura: number, altura: number, fundo = true) {
    this.pagina.drawRectangle({ x, y, width: largura, height: altura, color: fundo ? COR.fundo : undefined, borderColor: COR.linha, borderWidth: 0.8 });
  }
  linhaH(x: number, y: number, largura: number, cor = COR.linha, espessura = 0.6) {
    this.pagina.drawLine({ start: { x, y }, end: { x: x + largura, y }, thickness: espessura, color: cor });
  }
  /** Quanto falta até o rodapé. */
  get sobra() { return this.y - (MARGEM + 22); }

  /** O rodapé (a nota e a hora) e "Página X de N" no topo de cada página. */
  fechar() {
    const paginas = this.pdf.getPages(), total = paginas.length;
    paginas.forEach((p, i) => {
      const cinza = COR.apagada, tam = 7.5;
      const pagina = textoParaPdf(`Página ${i + 1} de ${total}`);
      p.drawText(pagina, { x: A4_DEITADO[0] - MARGEM - this.f.normal.widthOfTextAtSize(pagina, tam), y: A4_DEITADO[1] - MARGEM - 6, size: tam, font: this.f.normal, color: cinza });
      p.drawLine({ start: { x: MARGEM, y: MARGEM + 12 }, end: { x: A4_DEITADO[0] - MARGEM, y: MARGEM + 12 }, thickness: 0.6, color: COR.linha });
      const nota = cortar(this.rodapes.get(p) ?? "", this.f.normal, tam, this.largura - 180);
      p.drawText(nota, { x: MARGEM, y: MARGEM, size: tam, font: this.f.normal, color: cinza });
      const hora = textoParaPdf(`Gerado em ${formatInstantDateTime(this.geradoEm)}`);
      p.drawText(hora, { x: A4_DEITADO[0] - MARGEM - this.f.normal.widthOfTextAtSize(hora, tam), y: MARGEM, size: tam, font: this.f.normal, color: cinza });
    });
  }
}

/** Uma fileira de números em caixas: rótulo, valor grande e o detalhe (na cor do tom). */
function fileiraDeNumeros(g: Desenho, numeros: NumeroDoPdf[], altura = 74, tamanhoDoValor = 24) {
  const vao = 10, w = (g.largura - vao * (numeros.length - 1)) / numeros.length, topo = g.y;
  numeros.forEach((c, i) => {
    const x = MARGEM + i * (w + vao);
    g.caixa(x, topo - altura, w, altura);
    g.texto(cortar(c.rotulo, g.f.normal, 9, w - 24), x + 12, topo - 18, 9, g.f.normal, COR.secundaria);
    g.texto(cortar(c.valor, g.f.negrito, tamanhoDoValor, w - 24), x + 12, topo - 18 - tamanhoDoValor - 2, tamanhoDoValor, g.f.negrito, COR.tinta);
    g.texto(cortar(c.detalhe, g.f.normal, 8.5, w - 24), x + 12, topo - altura + 11, 8.5, g.f.normal, COR_DO_TOM[c.tom]);
  });
  g.y = topo - altura - 16;
}

/** As entregas no tempo: colunas com o valor em cima e o rótulo embaixo. */
function colunas(g: Desenho, x: number, yBase: number, largura: number, altura: number, grupos: GrupoDoRitmo[]) {
  const maior = Math.max(1, ...grupos.map((c) => c.concluidos));
  const passo = largura / grupos.length, bw = Math.min(26, passo * 0.6);
  const tam = grupos.length > 12 ? 6.5 : 7.5;
  g.linhaH(x, yBase, largura);
  grupos.forEach((c, i) => {
    const cx = x + i * passo + passo / 2, h = (c.concluidos / maior) * (altura - 14);
    if (h > 0) g.pagina.drawRectangle({ x: cx - bw / 2, y: yBase, width: bw, height: h, color: c.contemHoje ? COR.marca : rgb(0.47, 0.62, 0.95) });
    const v = n0(c.concluidos);
    g.texto(v, cx - g.f.negrito.widthOfTextAtSize(v, 8) / 2, yBase + h + 3, 8, g.f.negrito, COR.tinta);
    const r = cortar(c.rotulo, g.f.normal, tam, passo - 2);
    g.texto(r, cx - g.f.normal.widthOfTextAtSize(r, tam) / 2, yBase - 11, tam, g.f.normal, COR.apagada);
  });
}

type Coluna<T> = { titulo: string; largura: number; direita?: boolean; valor: (linha: T) => string; negrito?: (linha: T) => boolean; cor?: (linha: T) => RGB | undefined; marca?: (linha: T) => RGB | undefined };

/**
 * Uma tabela que continua na página seguinte, com o cabeçalho repetido. `grupos`
 * abre uma faixa com o título do grupo antes das linhas dele.
 */
function tabela<T>(g: Desenho, colunasDaTabela: Coluna<T>[], grupos: { titulo?: string; direita?: string; linhas: T[]; total?: T }[], novaPagina: () => void, alturaDaLinha = 16) {
  const flex = g.largura - colunasDaTabela.reduce((s, c) => s + c.largura, 0);
  const larguras = colunasDaTabela.map((c) => c.largura || flex);
  const cabecalho = () => {
    g.pagina.drawRectangle({ x: MARGEM, y: g.y - 16, width: g.largura, height: 16, color: COR.fundo });
    let x = MARGEM;
    colunasDaTabela.forEach((c, i) => {
      const t = c.titulo.toUpperCase();
      if (c.direita) g.textoADireita(t, x + larguras[i] - 6, g.y - 11, 7, g.f.negrito, COR.apagada);
      else g.texto(t, x + 6, g.y - 11, 7, g.f.negrito, COR.apagada);
      x += larguras[i];
    });
    g.y -= 16;
  };
  const garantir = (altura: number) => { if (g.sobra < altura) { novaPagina(); cabecalho(); } };
  const linha = (l: T, total = false) => {
    garantir(alturaDaLinha);
    let x = MARGEM;
    colunasDaTabela.forEach((c, i) => {
      const fonte = total || c.negrito?.(l) ? g.f.negrito : g.f.normal, tam = 8.5;
      const marca = c.marca?.(l);
      let dx = 6;
      if (marca) { g.pagina.drawRectangle({ x: x + 6, y: g.y - alturaDaLinha + 5.5, width: 6, height: 6, color: marca }); dx = 16; }
      const t = cortar(c.valor(l), fonte, tam, larguras[i] - dx - 6);
      if (c.direita) g.textoADireita(t, x + larguras[i] - 6, g.y - alturaDaLinha + 5, tam, fonte, c.cor?.(l) ?? COR.tinta);
      else g.texto(t, x + dx, g.y - alturaDaLinha + 5, tam, fonte, c.cor?.(l) ?? COR.tinta);
      x += larguras[i];
    });
    g.y -= alturaDaLinha;
    g.linhaH(MARGEM, g.y, g.largura, total ? COR.secundaria : COR.linha, total ? 0.8 : 0.5);
  };
  cabecalho();
  for (const grupo of grupos) {
    if (grupo.titulo) {
      garantir(18 + alturaDaLinha);
      g.texto(cortar(grupo.titulo, g.f.negrito, 9.5, g.largura - 160), MARGEM + 6, g.y - 13, 9.5, g.f.negrito, COR.tinta);
      if (grupo.direita) g.textoADireita(grupo.direita, MARGEM + g.largura - 6, g.y - 13, 7.5, g.f.normal, COR.apagada);
      g.y -= 18;
      g.linhaH(MARGEM, g.y, g.largura, COR.secundaria, 0.8);
      if (!grupo.linhas.length) {
        garantir(alturaDaLinha);
        g.texto("Nenhum item.", MARGEM + 6, g.y - alturaDaLinha + 5, 8.5, g.f.normal, COR.apagada);
        g.y -= alturaDaLinha;
      }
    }
    for (const l of grupo.linhas) linha(l);
    if (grupo.total) linha(grupo.total, true);
  }
  g.y -= 12;
}

function pagina1(g: Desenho, d: DadosDoPdf) {
  const { numeros, frases } = destaquesDoPdf(d);
  g.nova(`${d.nomeDoPeriodo}${d.pessoa ? ` · ${d.pessoa}` : ""}`, `Para a diretoria${d.anterior ? ` · comparado com ${ANTERIOR[d.periodo]} (${d.anterior.nome})` : ""}`, "Os números são os do Resumo do Controle interno nesta data.");
  fileiraDeNumeros(g, numeros, 82, 28);
  const altura = Math.min(250, g.sobra - 4), topo = g.y;
  const comGrafico = !!d.ritmo?.length;
  const wFrases = comGrafico ? g.largura * 0.55 : g.largura;
  // As três frases.
  g.caixa(MARGEM, topo - altura, wFrases, altura);
  g.texto("Em três frases", MARGEM + 14, topo - 22, 11, g.f.negrito, COR.tinta);
  let y = topo - 48;
  for (const f of frases) {
    g.pagina.drawCircle({ x: MARGEM + 19, y: y + 3.5, size: 3.5, color: COR_DO_TOM[f.tom] });
    for (const l of quebrar(f.texto, g.f.normal, 11, wFrases - 50)) { g.texto(l, MARGEM + 30, y, 11, g.f.normal, COR.tinta); y -= 15; }
    y -= 10;
  }
  // As entregas no tempo.
  if (comGrafico) {
    const x = MARGEM + wFrases + 10, w = g.largura - wFrases - 10;
    g.caixa(x, topo - altura, w, altura);
    g.texto(`Entregas ${POR_GRUPO[d.periodo]}`, x + 14, topo - 22, 11, g.f.negrito, COR.tinta);
    colunas(g, x + 14, topo - altura + 26, w - 28, altura - 66, d.ritmo!);
  }
  g.y = topo - altura - 14;
}

function pagina2(g: Desenho, d: DadosDoPdf) {
  const pontos = `Pontos: P = ${PESO_DO_TAMANHO.P}, M = ${PESO_DO_TAMANHO.M}, G = ${PESO_DO_TAMANHO.G}, só na entrega que passou por "Em validação" e tem tamanho.`;
  const nova = () => g.nova(d.pessoa ?? "Por pessoa", `${d.pessoa ? "Os números da pessoa" : "Coordenação e time"} · ${d.nomeDoPeriodo}`, pontos);
  nova();
  if (d.pessoa) {
    fileiraDeNumeros(g, cartoesDeEntrega(d.numeros, true).map((c) => ({ ...c, tom: "neutro" as const })), 70, 22);
  } else {
    type L = { nome: string; pontos: number; entregas: number; validadas: number; ciclo: number | null; voltas: number; retrabalho: number; chamados: string; andamento: number | null; pessoa: boolean };
    const linhas: L[] = d.porPessoa.map((p) => ({
      nome: p.nome, pontos: p.pontos, entregas: p.entregas, validadas: p.validadas, ciclo: p.cicloMedianoDias, voltas: p.voltasDaValidacao, retrabalho: p.retrabalho,
      chamados: p.chamados ? `${n0(p.chamadosNoPrazo)} de ${n0(p.chamados)}` : "—", andamento: p.userId ? d.fluxo.emAndamentoPorPessoa.get(p.userId) ?? 0 : null, pessoa: true,
    }));
    const n = d.numeros;
    const total: L = { nome: "Time", pontos: n.pontos, entregas: n.entregas, validadas: n.validadas, ciclo: n.cicloMedianoDias, voltas: n.voltasDaValidacao, retrabalho: n.retrabalho, chamados: n.chamados ? `${n0(n.chamadosNoPrazo)} de ${n0(n.chamados)}` : "—", andamento: d.fluxo.emAndamento, pessoa: false };
    const colunasDaTabela: Coluna<L>[] = [
      { titulo: "Pessoa", largura: 0, valor: (l) => l.nome, negrito: () => true },
      { titulo: "Pontos", largura: 70, direita: true, valor: (l) => n0(l.pontos), negrito: () => true },
      { titulo: "Itens", largura: 52, direita: true, valor: (l) => n0(l.entregas) },
      { titulo: "Validados", largura: 62, direita: true, valor: (l) => n0(l.validadas) },
      { titulo: "Ciclo", largura: 66, direita: true, valor: (l) => dias(l.ciclo) },
      { titulo: "Voltas", largura: 52, direita: true, valor: (l) => n0(l.voltas) },
      { titulo: "Retrabalho", largura: 70, direita: true, valor: (l) => n0(l.retrabalho), cor: (l) => (l.retrabalho > 1 && l.pessoa ? COR.ruim : undefined) },
      { titulo: "Chamados no prazo", largura: 104, direita: true, valor: (l) => l.chamados },
      { titulo: "Em andamento", largura: 84, direita: true, valor: (l) => (l.andamento === null ? "—" : n0(l.andamento)) },
    ];
    tabela(g, colunasDaTabela, [{ linhas, total }], nova, 18);
  }
  // O fluxo de agora, que não depende do período.
  if (g.sobra < 110) nova();
  g.texto("Fluxo agora", MARGEM, g.y - 4, 11, g.f.negrito, COR.tinta);
  g.texto("a foto de hoje, que não depende do período", MARGEM + g.f.negrito.widthOfTextAtSize("Fluxo agora", 11) + 8, g.y - 4, 8.5, g.f.normal, COR.apagada);
  g.y -= 14;
  fileiraDeNumeros(g, cartoesDoFluxo(d.fluxo).map((c) => ({ rotulo: c.rotulo, valor: c.valor, detalhe: c.detalhe, tom: c.alerta ? "ruim" as const : "neutro" as const })), 62, 20);
  // Com uma pessoa, o GitHub dela como contexto.
  if (d.pessoa && d.github !== undefined) {
    if (g.sobra < 60) nova();
    g.texto("GitHub (contexto)", MARGEM, g.y - 4, 11, g.f.negrito, COR.tinta);
    g.y -= 22;
    const linhas = d.github === null
      ? ["Sem conta GitHub vinculada, ou o GitHub não está conectado."]
      : [
        `${d.github.login ?? "Conta vinculada"} · ${plural(d.github.diasComAtividade, "dia", "dias")} com atividade`,
        (["COMMIT", "PULL_REQUEST", "REVIEW"] as const).map((t) => `${TYPE_LABELS[t]}: ${n0(d.github![t])}`).join(" · "),
        "Commits e PRs medem atividade, não entrega.",
      ];
    for (const l of linhas) { g.texto(l, MARGEM, g.y, 9.5, g.f.normal, COR.secundaria); g.y -= 14; }
  }
}

function paginasDaLista(g: Desenho, d: DadosDoPdf) {
  const grupos = gruposDaLista(d.resumo);
  const total = grupos.reduce((s, x) => s + x.quantos, 0);
  const nova = () => g.nova("Itens do período", `Uma linha por item, para conferir · ${d.nomeDoPeriodo}`, "O PR e o commit de cada item estão no Exportar em Excel.");
  nova();
  if (!total) { g.texto("Nenhum item foi concluído, cancelado ou planejado no período, e não há item em andamento.", MARGEM, g.y, 10, g.f.normal, COR.apagada); return; }
  const colunasDaTabela: Coluna<LinhaDaLista>[] = [
    { titulo: "Id", largura: 72, valor: (l) => l.id, cor: () => COR.marca },
    { titulo: "Título", largura: 0, valor: (l) => l.titulo },
    { titulo: "Situação", largura: 118, valor: (l) => SITUACOES[l.situacao], marca: (l) => hex(CORES_DA_SITUACAO[l.situacao].fundo) },
    { titulo: "Responsável", largura: 140, valor: (l) => l.responsavel },
    { titulo: "Data", largura: 78, direita: true, valor: (l) => l.data },
  ];
  tabela(g, colunasDaTabela, grupos.map((x) => ({ titulo: `${x.titulo} · ${n0(x.quantos)}`, direita: x.data, linhas: x.linhas })), nova);
}

export async function pdfDoResumo(d: DadosDoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(textoParaPdf(`Controle interno · ${d.nomeDoPeriodo}`));
  const f = { normal: await pdf.embedFont(StandardFonts.Helvetica), negrito: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const g = new Desenho(pdf, f, d.geradoEm);
  pagina1(g, d);
  pagina2(g, d);
  paginasDaLista(g, d);
  g.fechar();
  return pdf.save();
}

