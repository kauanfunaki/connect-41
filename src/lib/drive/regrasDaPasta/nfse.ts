// A leitura da NFS-e (DANFSe do padrão nacional) para as regras da pasta
// (15/12/2026, FUN-1335, lote 1). É a mesma leitura dos robôs da pasta de rede
// que renomeavam as notas de serviço (pdfplumber), refeita sobre os pedaços
// do pdf.js que o Connect já usa (`src/lib/contabil/textoDoPdf.ts`):
//
// - a marca d'água ("CANCELADA") é o texto acima de 20 pontos: diz se a nota
//   foi cancelada e sai do texto antes da leitura, senão as letras dela grudam
//   nas linhas ("DLocal da Prestação");
// - o número é a linha logo abaixo do cabeçalho "Número da NFS-e", sem zeros à
//   esquerda;
// - o município é o de "Local da Prestação", nos dois jeitos que o DANFSe
//   escreve ("Mogi Mirim (SP)" e "Umuarama / PR");
// - o valor é o primeiro "R$" depois de "Valor total da NFS-e";
// - o nome do prestador e do tomador é a linha abaixo de "Nome / Nome
//   empresarial" no bloco de cada um, só o que fica à esquerda da coluna
//   "Município";
// - o CNPJ (ou CPF) de cada um é o primeiro documento do bloco. O robô não lia
//   o CNPJ; aqui ele é o que acha a empresa no Connect.
//
// Puro: recebe os pedaços da primeira página, devolve os campos e o que faltou.

import type { StructuredTextItem } from "unpdf";
import { textoDaPagina } from "@/lib/contabil/textoDoPdf";
import { semCaracteresProibidos } from "./regras";

/** O texto acima deste tamanho é a marca d'água, não o conteúdo da nota. */
export const TAMANHO_DA_MARCA_DAGUA = 20;

export type PedacoDoPdf = Pick<StructuredTextItem, "str" | "x" | "y" | "width" | "fontSize">;

export type ParteDaNota = { nome: string | null; documento: string | null };

export type NfseLida = {
  numero: string | null;
  prestador: ParteDaNota;
  tomador: ParteDaNota;
  /** O município da prestação, em maiúsculas, sem os caracteres que o Windows recusa em nome de arquivo. */
  cidade: string | null;
  /** "2.275,00": como o DANFSe escreve, sem o "R$". */
  valor: string | null;
  /** O valor bruto do serviço, no mesmo formato: o do padrão "número, CNPJ e valor". */
  valorBruto: string | null;
  cancelada: boolean;
};

/** Separa a marca d'água: os pedaços grandes dizem se é cancelada; o resto é o conteúdo. */
export function separarMarcaDagua(pedacos: readonly PedacoDoPdf[]): { conteudo: PedacoDoPdf[]; cancelada: boolean } {
  const marca = pedacos
    .filter((p) => p.fontSize > TAMANHO_DA_MARCA_DAGUA)
    .map((p) => p.str)
    .join("")
    .replace(/\s+/g, "")
    .toUpperCase();
  return { conteudo: pedacos.filter((p) => p.fontSize <= TAMANHO_DA_MARCA_DAGUA), cancelada: marca.includes("CANCELAD") };
}

const DOCUMENTO = /\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2})\b/;

/** Os pedaços numa mesma linha, com a tolerância do pdfplumber. */
function mesmaLinha(a: number, b: number): boolean {
  return Math.abs(a - b) < 3;
}

/**
 * O nome empresarial de um bloco ("PRESTADOR" ou "TOMADOR"): a linha abaixo do
 * cabeçalho "Nome / Nome empresarial" do bloco, só o que fica à esquerda da
 * coluna "Município" (o nome e a cidade vêm na mesma linha). No PDF, y cresce
 * para cima: "abaixo" é y menor.
 */
export function nomeDoBloco(pedacos: readonly PedacoDoPdf[], bloco: "PRESTADOR" | "TOMADOR"): string | null {
  const titulo = pedacos.filter((p) => p.str.trim().toUpperCase().startsWith(bloco)).sort((a, b) => b.y - a.y)[0];
  if (!titulo) return null;
  // O cabeçalho "Nome": o primeiro que aparece da altura do título para baixo.
  const cabecalho = pedacos
    .filter((p) => p.y <= titulo.y + 15 && /^NOME/i.test(p.str.trim()))
    .sort((a, b) => b.y - a.y)[0];
  if (!cabecalho) return null;
  const municipio = pedacos.find((p) => mesmaLinha(p.y, cabecalho.y) && p.str.trim().toUpperCase().startsWith("MUNIC"));
  const abaixo = pedacos.filter((p) => cabecalho.y - p.y > 3 && cabecalho.y - p.y < 15 && p.str.trim());
  if (abaixo.length === 0) return null;
  const alturaDaLinha = Math.max(...abaixo.map((p) => p.y));
  const linha = abaixo
    .filter((p) => mesmaLinha(p.y, alturaDaLinha) && (!municipio || p.x + p.width <= municipio.x + 1))
    .sort((a, b) => a.x - b.x);
  const nome = linha.map((p) => p.str.trim()).join(" ").replace(/\s+/g, " ").trim();
  return nome || null;
}

/** O primeiro CNPJ ou CPF do texto entre o título do bloco e o próximo título. */
export function documentoDoBloco(texto: string, bloco: "PRESTADOR" | "TOMADOR"): string | null {
  const inicio = texto.search(new RegExp(`^${bloco}`, "im"));
  if (inicio < 0) return null;
  const resto = texto.slice(inicio + bloco.length);
  // O bloco acaba no título seguinte (do tomador, do intermediário, do serviço).
  const fim = resto.search(/^(TOMADOR|INTERMEDI|SERVI[ÇC]O|DISCRIMINA)/im);
  const m = (fim >= 0 ? resto.slice(0, fim) : resto).match(DOCUMENTO);
  return m ? m[1].replace(/\D/g, "") : null;
}

/** O número logo abaixo do cabeçalho "Número da NFS-e", sem zeros à esquerda. */
export function numeroDaNota(texto: string): string | null {
  const m = texto.match(/N[ÚU]MERO\s*DA\s*NFS-?E[^\n]*\n\s*(\d+)/i);
  if (!m) return null;
  const sem = m[1].replace(/^0+/, "");
  return sem || null;
}

/** O município de "Local da Prestação": "… Mogi Mirim (SP)" ou "… Umuarama / PR / -". */
export function cidadeDaPrestacao(texto: string): string | null {
  const idx = texto.search(/Local\s*da\s*Presta[çc][ãa]o/i);
  if (idx < 0) return null;
  const depois = texto.slice(idx).replace(/^[^\n]*/, "");
  const m = depois.match(/^\s*[\d.]+(?:\s*\/\s*[\d-]*)?\s+[\d.]+\s+(.+?)\s*(?:\(\s*[A-Za-z]{2}\s*\)|\/\s*[A-Za-z]{2}\b)/m);
  if (!m) return null;
  const cidade = semCaracteresProibidos(m[1].replace(/\s+/g, " ").trim().toUpperCase());
  return cidade || null;
}

/** O primeiro "R$ 1.234,56" depois de "Valor total da NFS-e". */
export function valorDaNota(texto: string): string | null {
  const idx = texto.search(/VALOR\s*TOTAL\s*DA\s*NFS-?E/i);
  if (idx < 0) return null;
  const m = texto.slice(idx).match(/R\$\s*([\d.]+,\d{2})/);
  return m ? m[1] : null;
}

/** Lê os campos da NFS-e da primeira página. Nada lança: o que não achou volta `null`. */
export function lerNfse(primeiraPagina: readonly PedacoDoPdf[]): NfseLida {
  const { conteudo, cancelada } = separarMarcaDagua(primeiraPagina);
  const texto = textoDaPagina(conteudo);
  return {
    numero: numeroDaNota(texto),
    prestador: { nome: nomeDoBloco(conteudo, "PRESTADOR"), documento: documentoDoBloco(texto, "PRESTADOR") },
    tomador: { nome: nomeDoBloco(conteudo, "TOMADOR"), documento: documentoDoBloco(texto, "TOMADOR") },
    cidade: cidadeDaPrestacao(texto),
    valor: valorDaNota(texto),
    valorBruto: null,
    cancelada,
  };
}

/** O PDF tem camada de texto? Sem ela é imagem, e o Connect não faz OCR (fica para o agente). */
export function temTexto(paginas: readonly (readonly PedacoDoPdf[])[]): boolean {
  return paginas.some((p) => p.some((x) => x.str.trim().length > 0));
}
