// O PDF do Resumo do Controle interno (02/12/2026, melhoria-956, decisão 13):
// os números do período e as quatro listas, para enviar. O texto sai de
// `linhasDoPdf` (puro e testado); `pdfDoResumo` só desenha, com o pdf-lib que
// os documentos do DP já usam. Fonte padrão (Helvetica, WinAnsi): o que ela
// não desenha vira o equivalente simples, como nos documentos do DP.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { TYPE_LABELS } from "@/lib/github/types";
import { formatarNumero, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import type { PessoaNasEntregas } from "./entregas";
import type { ResumoDoPeriodo, ItemParaResumo } from "./resumo";
import { cartoesDeEntrega, cartoesDoFluxo, type FluxoAgora, type NumerosDeEntrega } from "./resumoPorPessoa";
import { PESO_DO_TAMANHO, SITUACOES, idCurtoDoItem } from "./regras";

export type GithubDoPdf = { login: string | null; diasComAtividade: number; COMMIT: number; PULL_REQUEST: number; REVIEW: number } | null;

export type DadosDoPdf = {
  /** "Mês de dezembro de 2026". */
  periodo: string;
  pessoa: string | null;
  geradoEm: Date;
  numeros: NumerosDeEntrega;
  fluxo: FluxoAgora;
  /** A tabela por pessoa, só com "Todas". */
  porPessoa: PessoaNasEntregas[];
  /** O GitHub da pessoa escolhida; undefined quando não se mostra. */
  github?: GithubDoPdf;
  resumo: ResumoDoPeriodo;
};

export type LinhaDoPdf = { texto: string; estilo: "titulo" | "subtitulo" | "secao" | "texto" | "item" | "nota" };

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const quem = (i: ItemParaResumo) => i.assigneeName ?? "Sem responsável";

export function linhasDoPdf(d: DadosDoPdf): LinhaDoPdf[] {
  const l: LinhaDoPdf[] = [];
  const add = (estilo: LinhaDoPdf["estilo"], texto: string) => l.push({ estilo, texto });
  add("titulo", "Resumo do Controle interno");
  add("subtitulo", `${d.periodo} · ${d.pessoa ?? "Todas as pessoas"}`);
  add("nota", `Gerado em ${formatInstantDateTime(d.geradoEm)}`);

  add("secao", "Números de entrega");
  for (const c of cartoesDeEntrega(d.numeros, !!d.pessoa)) add("texto", `${c.rotulo}: ${c.valor} (${c.detalhe})`);
  add("nota", `Pontos só na entrega que passou por "Em validação" e tem tamanho: P = ${PESO_DO_TAMANHO.P}, M = ${PESO_DO_TAMANHO.M}, G = ${PESO_DO_TAMANHO.G}.`);

  add("secao", "Fluxo agora");
  for (const c of cartoesDoFluxo(d.fluxo)) add("texto", `${c.rotulo}: ${c.valor} (${c.detalhe})`);

  if (!d.pessoa && d.porPessoa.length) {
    add("secao", "Por pessoa");
    for (const p of d.porPessoa) {
      const ciclo = p.cicloMedianoDias === null ? "—" : `${formatarNumero(p.cicloMedianoDias, 1)} dias`;
      const chamados = p.chamados ? `${p.chamadosNoPrazo} de ${p.chamados}` : "—";
      add("item", `${p.nome}: ${p.pontos} pts · ${p.validadas} de ${p.entregas} validados · ciclo ${ciclo} · ${p.voltasDaValidacao} voltas · ${p.retrabalho} de retrabalho · chamados no prazo ${chamados}`);
    }
  }

  if (d.pessoa && d.github !== undefined) {
    add("secao", "GitHub (contexto)");
    if (d.github === null) add("texto", "Sem conta GitHub vinculada, ou o GitHub não está conectado.");
    else {
      add("texto", `${d.github.login ?? "Conta vinculada"} · ${d.github.diasComAtividade} ${d.github.diasComAtividade === 1 ? "dia" : "dias"} com atividade`);
      add("texto", (["COMMIT", "PULL_REQUEST", "REVIEW"] as const).map((t) => `${TYPE_LABELS[t]}: ${formatarNumero(d.github![t], 0)}`).join(" · "));
      add("nota", "Commits e PRs medem atividade, não entrega.");
    }
  }

  const lista = <T extends ItemParaResumo>(titulo: string, itens: T[], detalhe: (i: T) => string) => {
    add("secao", `${titulo} (${itens.length})`);
    if (!itens.length) add("nota", "Nenhum item.");
    for (const i of itens) add("item", `${idCurtoDoItem(i)} · ${i.title} — ${detalhe(i)}`);
  };
  const r = d.resumo;
  lista("Concluídos no período", r.concluidos, (i) => `${quem(i)}, em ${formatInstantDate(i.em)}${i.prUrl ? ` · PR ${i.prUrl}` : ""}`);
  lista("Em andamento agora", r.emAndamento, (i) => `${quem(i)} · ${SITUACOES[i.status]}${i.dueDate ? ` · prazo ${br(i.dueDate)}` : ""}`);
  lista("Planejados", r.planejados, (i) => `${quem(i)}${i.dueDate ? ` · prazo ${br(i.dueDate)}` : ""}`);
  lista("Cancelados no período", r.cancelados, (i) => `${quem(i)}, em ${formatInstantDate(i.em)}`);
  return l;
}

/** O que a Helvetica padrão (WinAnsi) não desenha vira o equivalente simples. */
export const textoParaPdf = (t: string) =>
  t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

const TAMANHO: Record<LinhaDoPdf["estilo"], number> = { titulo: 16, subtitulo: 11, secao: 12, texto: 10, item: 9.5, nota: 8.5 };

export async function pdfDoResumo(d: DadosDoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margem = 50, largura = 595.28 - 2 * margem;
  const cor = rgb(0.08, 0.1, 0.16), cinza = rgb(0.4, 0.42, 0.48);
  let pagina: PDFPage = pdf.addPage([595.28, 841.89]);
  let y = pagina.getHeight() - margem;
  const escrever = (texto: string, tamanho: number, fonte: PDFFont, recuo: number, tom = cor) => {
    let linha = "";
    const soltar = () => {
      if (y < margem + tamanho) { pagina = pdf.addPage([595.28, 841.89]); y = pagina.getHeight() - margem; }
      pagina.drawText(linha, { x: margem + recuo, y, size: tamanho, font: fonte, color: tom });
      y -= tamanho + 4;
    };
    for (const palavra of textoParaPdf(texto).split(/\s+/)) {
      const tenta = linha ? `${linha} ${palavra}` : palavra;
      if (linha && fonte.widthOfTextAtSize(tenta, tamanho) > largura - recuo) { soltar(); linha = palavra; } else linha = tenta;
    }
    if (linha) soltar();
  };
  for (const { estilo, texto } of linhasDoPdf(d)) {
    if (estilo === "secao") y -= 10;
    const fonte = estilo === "titulo" || estilo === "secao" ? negrito : normal;
    escrever(estilo === "item" ? `- ${texto}` : texto, TAMANHO[estilo], fonte, estilo === "item" ? 8 : 0, estilo === "nota" || estilo === "subtitulo" ? cinza : cor);
    if (estilo === "titulo") y -= 2;
  }
  return pdf.save();
}
