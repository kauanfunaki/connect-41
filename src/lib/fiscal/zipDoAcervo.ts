// "Baixar todos em ZIP" do acervo de Documentos fiscais e "Baixar os XML" da
// conferência de chaves (04/12/2026, MIG-1056, fase 4, desenho A).
//
// O XML não mora no Connect: a nota que veio do motor do SPED tem o XML
// guardado lá (`renderizavel`), e o motor devolve até 500 por pedido, num zip
// (`obterXmls`). Aqui os zips do motor viram um só, com `fora_do_zip.csv`
// dizendo o que ficou de fora e por quê — quem baixa vê no próprio arquivo, em
// vez de contar XML para descobrir.
//
// Puro: a separação, a montagem e o CSV. O banco e a rede ficam em
// `zipDoAcervoServidor.ts`.

import { strToU8, unzipSync, zipSync } from "fflate";
import { formatarNumero } from "@/lib/format";
import { MAXIMO_DE_XMLS_POR_PEDIDO, type DocumentoParaXml, type XmlsDoMotor } from "@/lib/sped/client";
import { identificadorDoMotor, nomeNaFila } from "@/lib/fiscal/sped/local/acervo";

/** Quantos documentos um ZIP leva (quatro pedidos ao motor). */
export const MAXIMO_NO_ZIP = 2000;

export type DocumentoParaOZip = {
  accessKey: string | null;
  type: "NFE" | "NFCE" | "CTE" | "NFSE";
  number: string;
  series: string | null;
  competence: string;
  origin: "SPED" | "UPLOAD" | "OMIE";
  renderizavel: boolean;
  spedTipo: string | null;
  spedIdentificador: string | null;
};

const TIPO: Record<DocumentoParaOZip["type"], string> = { NFE: "NF-e", NFCE: "NFC-e", CTE: "CT-e", NFSE: "NFS-e" };

export const MOTIVO_FORA = {
  entrada: "Entrada de XML: o Connect lê o XML e não guarda o arquivo",
  omie: "Veio do Omie, sem XML",
  indice: "O SPED só tem o índice desta nota, sem o XML",
  semIdentificador: "Sem o identificador da nota no SPED",
  naoDevolvido: "O SPED não devolveu o XML",
} as const;

export class ErroDoZip extends Error {
  constructor(mensagem: string, readonly status: number) {
    super(mensagem);
  }
}

type Pedido<D> = { doc: D; motor: DocumentoParaXml };
export type ForaDoZip<D> = { doc: D; motivo: string };

/** O que se pede ao motor (a nota dele com o XML guardado) e o que fica de fora, com o motivo. */
export function separarParaOZip<D extends DocumentoParaOZip>(docs: readonly D[]): { pedir: Pedido<D>[]; fora: ForaDoZip<D>[] } {
  const pedir: Pedido<D>[] = [];
  const fora: ForaDoZip<D>[] = [];
  for (const doc of docs) {
    if (doc.origin === "UPLOAD") { fora.push({ doc, motivo: MOTIVO_FORA.entrada }); continue; }
    if (doc.origin === "OMIE") { fora.push({ doc, motivo: MOTIVO_FORA.omie }); continue; }
    if (!doc.renderizavel) { fora.push({ doc, motivo: MOTIVO_FORA.indice }); continue; }
    const motor = identificadorDoMotor(doc);
    if (motor) pedir.push({ doc, motor });
    else fora.push({ doc, motivo: MOTIVO_FORA.semIdentificador });
  }
  return { pedir, fora };
}

/** O CSV do que ficou de fora: `;`, BOM e a chave como `="…"`, para o Excel não a virar notação científica. */
export function csvDoQueFicouDeFora(fora: readonly ForaDoZip<DocumentoParaOZip>[]): string {
  const linhas = fora.map(({ doc, motivo }) => [doc.accessKey ? `="${doc.accessKey}"` : "", TIPO[doc.type], doc.number, doc.series ?? "", doc.competence, motivo].join(";"));
  return `﻿${["chave;tipo;numero;serie;competencia;motivo", ...linhas].join("\r\n")}`;
}

/** Nome que ainda não está no zip: o repetido ganha `~2`, `~3`… antes da extensão. */
function nomeLivre(nome: string, usados: Record<string, Uint8Array>): string {
  if (!(nome in usados)) return nome;
  const ponto = nome.lastIndexOf(".");
  const [base, ext] = ponto > nome.lastIndexOf("/") ? [nome.slice(0, ponto), nome.slice(ponto)] : [nome, ""];
  for (let n = 2; ; n++) if (!(`${base}~${n}${ext}` in usados)) return `${base}~${n}${ext}`;
}

/**
 * O ZIP: os XML que o motor devolveu, de 500 em 500, com as pastas que ele
 * mandou (`nfe/`, `cte/`, `nfse/`), e `fora_do_zip.csv` quando algo faltou. O
 * que o motor não devolveu (sem XML guardado, de outra raiz) só é procurado
 * pelo nome quando a conta dele diz que faltou.
 */
export async function montarZipDoAcervo<D extends DocumentoParaOZip>(docs: readonly D[], pedir: (lote: DocumentoParaXml[]) => Promise<XmlsDoMotor>): Promise<{ bytes: Uint8Array; noZip: number; fora: number }> {
  const { pedir: aPedir, fora } = separarParaOZip(docs);
  if (aPedir.length > MAXIMO_NO_ZIP) throw new ErroDoZip(`São ${formatarNumero(aPedir.length, 0)} XML; o ZIP leva até ${formatarNumero(MAXIMO_NO_ZIP, 0)} por vez. Filtre por competência ou tipo.`, 422);
  const entradas: Record<string, Uint8Array> = {};
  let noZip = 0;
  for (let i = 0; i < aPedir.length; i += MAXIMO_DE_XMLS_POR_PEDIDO) {
    const lote = aPedir.slice(i, i + MAXIMO_DE_XMLS_POR_PEDIDO);
    const resposta = await pedir(lote.map((p) => p.motor));
    const devolvidos = new Set<string>();
    for (const [nome, dados] of Object.entries(unzipSync(resposta.bytes))) {
      if (nome.endsWith("/")) continue;
      devolvidos.add(nome);
      entradas[nomeLivre(nome, entradas)] = dados;
      noZip += 1;
    }
    if (devolvidos.size < lote.length) {
      for (const p of lote) if (!devolvidos.has(`${p.motor.tipo}/${nomeNaFila(p.motor)}`)) fora.push({ doc: p.doc, motivo: MOTIVO_FORA.naoDevolvido });
    }
  }
  if (noZip === 0) throw new ErroDoZip("Nenhum XML destes documentos está guardado no SPED.", 404);
  if (fora.length > 0) entradas[nomeLivre("fora_do_zip.csv", entradas)] = strToU8(csvDoQueFicouDeFora(fora));
  return { bytes: zipSync(entradas, { level: 6 }), noZip, fora: fora.length };
}
