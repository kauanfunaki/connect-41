// A leitura da NF-e para as regras da pasta (16/12/2026, FUN-1400, lote 2 do
// FUN-1335), do XML ou do PDF (o DANFE). Substitui os robôs da pasta de rede
// das notas de saída, que liam só o PDF:
//
// - o robô tirava o número do primeiro "Nº" da página. Aqui ele sai da **chave
//   de acesso** (44 dígitos com dígito verificador), que também diz o emitente
//   e é o que acha o duplicado: "Nº" também é número de endereço;
// - o destinatário é a linha abaixo do primeiro "Nome / Razão social", como no
//   robô. O robô levava junto o que vinha na mesma linha, e o CNPJ (ou o CPF) e
//   a data iam parar no nome do arquivo: aqui a linha é cortada neles;
// - o XML, quando é ele que chega, traz tudo pronto (`lerXmlFiscal`).
//
// Puro: recebe os pedaços do PDF ou o texto do XML, devolve os campos.

import { textoDaPagina } from "@/lib/contabil/textoDoPdf";
import { chaveDeAcessoValida, lerXmlFiscal, modeloDaChave } from "@/lib/fiscal/xml";
import { separarMarcaDagua, type ParteDaNota, type PedacoDoPdf } from "./nfse";

export type NfeLida = {
  /** 44 dígitos, com o dígito verificador conferido e modelo 55. */
  chave: string | null;
  numero: string | null;
  emitente: ParteDaNota;
  destinatario: ParteDaNota;
  /** "1.234,50", como o DANFE escreve. */
  valor: string | null;
  cancelada: boolean;
};

const MODELO_DA_NFE = "55";

/** CNPJ ou CPF, com ou sem a pontuação. */
const DOCUMENTO = /(?<!\d)(?:\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/;
const DATA = /(?<!\d)\d{2}\/\d{2}\/\d{4}(?!\d)/;

/**
 * A chave de acesso da própria nota no texto do DANFE. Ela vem em onze blocos
 * de quatro dígitos e às vezes divide a linha com outro número (o telefone, o
 * CEP), por isso cada começo de bloco é testado e só vale a que fecha o dígito
 * verificador. O que está nos dados adicionais fica de fora: ali entra a chave
 * de outra nota, a referenciada numa devolução.
 */
export function chaveDoDanfe(texto: string): string | null {
  const fim = texto.search(/DADOS\s*ADICIONAIS|INFORMA[ÇC][ÕO]ES\s*COMPLEMENTARES/i);
  for (const linha of (fim >= 0 ? texto.slice(0, fim) : texto).split("\n")) {
    for (const trecho of linha.match(/\d[\d .\-/]*\d/g) ?? []) {
      const blocos = trecho.match(/\d+/g) ?? [];
      for (let i = 0; i < blocos.length; i++) {
        let chave = "";
        for (let j = i; j < blocos.length && chave.length < 44; j++) chave += blocos[j];
        if (chaveDeAcessoValida(chave) && modeloDaChave(chave) === MODELO_DA_NFE) return chave;
      }
    }
  }
  return null;
}

/**
 * O que a chave diz sozinha: o número e o documento do emitente. O produtor
 * rural pessoa física emite nas séries 920 a 969, e o CPF vem no lugar do CNPJ,
 * com três zeros na frente.
 */
export function partesDaChaveDaNfe(chave: string): { numero: string; emitente: string } {
  const serie = Number(chave.slice(22, 25));
  const documento = chave.slice(6, 20);
  const porCpf = serie >= 920 && serie <= 969 && documento.startsWith("000");
  return { numero: String(Number(chave.slice(25, 34))), emitente: porCpf ? documento.slice(3) : documento };
}

/** O começo do CNPJ na frente do nome, que é a razão social do MEI ("12.345.678 FULANO DE TAL"). */
const RAIZ_DO_CNPJ = /^\s*\d{2}\.\d{3}\.\d{3}(?=\s)/;

/** Tira CNPJ e CPF do nome: o MEI traz um dos dois na razão social, e documento não vai para nome de arquivo. */
export function nomeSemDocumento(nome: string | null): string | null {
  if (!nome) return null;
  const limpo = nome
    .replace(new RegExp(DOCUMENTO.source, "g"), " ")
    .replace(RAIZ_DO_CNPJ, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–,;]+|[\s\-–,;]+$/g, "");
  return limpo || null;
}

/** A linha do destinatário no DANFE: o nome, cortado no documento ou na data, e o documento. */
export function destinatarioDoDanfe(texto: string): ParteDaNota {
  const linhas = texto.split("\n");
  const titulo = linhas.findIndex((l) => /NOME\s*\/\s*RAZ[ÃA]O\s*SOCIAL/i.test(l));
  const linha = titulo >= 0 ? (linhas[titulo + 1] ?? "") : "";
  const documento = linha.match(DOCUMENTO);
  const corte = Math.min(documento?.index ?? linha.length, linha.match(DATA)?.index ?? linha.length);
  return { nome: nomeSemDocumento(linha.slice(0, corte)), documento: documento ? documento[0].replace(/\D/g, "") : null };
}

/** O "Valor total da nota": o último valor da linha abaixo do título, que fica no fim da linha do quadro do imposto. */
export function valorDoDanfe(texto: string): string | null {
  const linhas = texto.split("\n");
  const titulo = linhas.findIndex((l) => /(VALOR|V\.?)\s*TOTAL\s*DA\s*NOTA/i.test(l));
  const valores = titulo >= 0 ? (linhas[titulo + 1] ?? "").match(/\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/g) : null;
  return valores?.at(-1) ?? null;
}

/** Lê a NF-e da primeira página do DANFE. Nada lança: o que não achou volta `null`. */
export function lerDanfe(primeiraPagina: readonly PedacoDoPdf[]): NfeLida {
  const { conteudo, cancelada } = separarMarcaDagua(primeiraPagina);
  const texto = textoDaPagina(conteudo);
  const chave = chaveDoDanfe(texto);
  const daChave = chave ? partesDaChaveDaNfe(chave) : null;
  return {
    chave,
    numero: daChave?.numero ?? null,
    emitente: { nome: null, documento: daChave?.emitente ?? null },
    destinatario: destinatarioDoDanfe(texto),
    valor: valorDoDanfe(texto),
    cancelada,
  };
}

/** "1234.5" → "1.234,50". `null` no que não é número. */
export function valorNoFormatoDaNota(valor: string | number | null): string | null {
  const n = valor === null || valor === "" ? Number.NaN : Number(valor);
  return Number.isFinite(n) ? new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) : null;
}

/** O texto do XML: UTF-8, ou Windows-1252 nos emissores antigos. */
export function textoDoXml(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Lê a NF-e do XML. A recusa vem com a frase que a tela mostra. */
export function lerNfeDoXml(xml: string): { ok: true; nota: NfeLida } | { ok: false; motivo: string } {
  const r = lerXmlFiscal(xml);
  if (!r.ok) {
    if (r.motivo === "documento_desconhecido") return { ok: false, motivo: "O XML não é de uma NF-e. Pode ser o evento de cancelamento ou de carta de correção." };
    if (r.motivo === "xml_invalido") return { ok: false, motivo: "Não deu para ler o XML: o arquivo pode estar corrompido." };
    return { ok: false, motivo: "O XML da nota está incompleto ou com a chave de acesso inválida." };
  }
  const d = r.documento;
  if (d.tipo !== "NFE" || !d.chaveAcesso) return { ok: false, motivo: "O XML é de outro documento fiscal, não de uma NF-e." };
  return {
    ok: true,
    nota: {
      chave: d.chaveAcesso,
      numero: d.numero.replace(/^0+(?=\d)/, ""),
      emitente: d.emitente,
      destinatario: { nome: nomeSemDocumento(d.destinatario.nome), documento: d.destinatario.documento },
      valor: valorNoFormatoDaNota(d.valorTotal),
      cancelada: d.cancelada,
    },
  };
}

/** O mesmo CNPJ (matriz e filiais contam como um) ou o mesmo CPF. */
export function mesmaEmpresa(a: string | null, b: string | null): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return a.length === 14 ? a.slice(0, 8) === b.slice(0, 8) : a === b;
}

/**
 * A nota chegou para a empresa da pasta, e não saiu dela: a regra é das notas
 * de saída, e o nome pelo destinatário ficaria errado.
 */
export function ehNotaRecebida(nota: Pick<NfeLida, "emitente" | "destinatario">, documentoDaEmpresa: string | null): boolean {
  const daPasta = documentoDaEmpresa?.replace(/\D/g, "") ?? null;
  return mesmaEmpresa(nota.destinatario.documento, daPasta) && !mesmaEmpresa(nota.emitente.documento, daPasta);
}
