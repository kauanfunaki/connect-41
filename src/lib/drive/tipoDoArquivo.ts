// O que entra no Drive, conferido pelos bytes. Funções puras.
//
// Mesma regra dos anexos das pendências (src/lib/financeiro/pendencias/anexo.ts):
// o tipo é o que o começo do arquivo diz, não o que o nome ou o navegador
// dizem, e a extensão gravada sai do tipo conferido. A diferença é a lista: o
// Drive guarda o arquivo do dia a dia do escritório — contrato em Word, planilha,
// extrato OFX, arquivo de retorno do banco, recibo da Receita —, e os anexos só
// PDF, imagem e XML.
//
// Ficam de fora de propósito: HTML, SVG e tudo que o navegador executaria se
// alguém abrisse direto, além de executável e instalador. A única exceção é o
// extrato de banco em .xls que é só uma tabela HTML (`ehTabelaDoExcelEmHtml`). O download sai sempre
// como anexo e com `nosniff`; a prévia (inline) só vale para PDF e imagem.

import { sanearNomeDoArquivo, tipoPelosBytes } from "@/lib/financeiro/pendencias/anexo";

const MB = 1024 * 1024;

/**
 * Por arquivo, com os Arquivos no disco do container (sem as variáveis
 * ARQUIVOS_S3_*). É também o limite dos outros donos de `validarArquivoDoDrive`
 * (chamados, atendimento, Controle interno), que guardam no disco.
 */
export const TAMANHO_MAXIMO_NO_DISCO = 10 * MB;

/**
 * Por arquivo, com os Arquivos no bucket R2 (decisão do Kauan, 11/12/2026,
 * MIG-1120 passo D). O proxy guarda até 101 MB de corpo
 * (`proxyClientMaxBodySize` em next.config.ts): o 1 MB a mais é o envelope
 * multipart. Quem decide qual dos dois vale é `tamanhoMaximoNoDrive()`, em
 * ./limiteServidor.ts.
 */
export const TAMANHO_MAXIMO_NO_BUCKET = 100 * MB;

/** "10 MB", "100 MB": o limite como aparece nas mensagens. */
export function rotuloDoLimite(bytes: number): string {
  return `${Math.floor(bytes / MB)} MB`;
}

/**
 * A versão da lista de formatos aceitos. Mude quando um formato que era
 * recusado passar a entrar: o robô da pasta de rede lê este valor e tenta de
 * novo, uma vez, o que foi recusado por formato com outra versão
 * (`tentarDeNovoPeloFormato`, em ./cargaDaRede.mjs).
 */
export const VERSAO_DOS_FORMATOS = "2026-12-16";

export type TipoNoDrive = { mime: string; ext: string; previa: boolean };

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** `{\rtf`: o começo de todo RTF. */
const RTF = [0x7b, 0x5c, 0x72, 0x74, 0x66];

/** Formatos que são um ZIP por dentro; a extensão do nome decide qual deles é. */
const DENTRO_DE_ZIP: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  // Excel com macro (11/12/2026): só para baixar. A macro nunca roda no
  // Connect; o download sai como anexo, e o Excel de quem abre pergunta antes.
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  zip: "application/zip",
};

/** Office antigo (contêiner OLE). Sem extensão conhecida, não entra: OLE pode ser qualquer coisa. */
const DENTRO_DE_OLE: Record<string, string> = {
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
  ppt: "application/vnd.ms-powerpoint",
  msg: "application/vnd.ms-outlook",
};

/** Texto puro que o escritório troca com banco, Receita e cliente. */
const TEXTO: Record<string, string> = {
  txt: "text/plain",
  csv: "text/csv",
  ofx: "application/x-ofx",
  ret: "text/plain",
  rem: "text/plain",
};

/**
 * Arquivos dos programas da Receita (PGD, ReceitaNet): a declaração (.DEC), o
 * recibo (.REC) e a cópia de segurança (.DBK). O formato é de cada programa e
 * muda de ano para ano — às vezes texto, às vezes binário —, sem assinatura
 * pública em que confiar. Então entram pela extensão, só para baixar, desde
 * que o começo não seja de executável, script ou página (`pareceAtivo`).
 */
const DA_RECEITA = new Set(["dec", "rec", "dbk"]);

function comecaCom(bytes: Uint8Array, assinatura: number[], deslocamento = 0): boolean {
  if (bytes.length < deslocamento + assinatura.length) return false;
  return assinatura.every((b, i) => bytes[deslocamento + i] === b);
}

function extensaoDoNome(nome: string): string {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(nome.trim());
  return m ? m[1].toLowerCase() : "";
}

/** Controle que aparece em texto de verdade: tab, quebras de linha, form feed e o EOF do DOS. */
const CONTROLE_DE_TEXTO = new Set([0x09, 0x0a, 0x0c, 0x0d, 0x1a]);

/** O primeiro byte que conta: depois do BOM UTF-8 e dos espaços e quebras de linha. */
function inicioDoConteudo(bytes: Uint8Array): number {
  let i = comecaCom(bytes, [0xef, 0xbb, 0xbf]) ? 3 : 0;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  return i;
}

/**
 * Texto: nenhum byte nulo no começo, quase nenhum caractere de controle, e não
 * começa com "<". Começar com "<" é marcação — XML já foi reconhecido antes,
 * então o que sobra aqui é HTML ou SVG, que não entram.
 */
function ehTexto(bytes: Uint8Array): boolean {
  const amostra = bytes.subarray(0, 4096);
  if (amostra.includes(0)) return false;
  let controles = 0;
  for (const b of amostra) if (b < 0x20 && !CONTROLE_DE_TEXTO.has(b)) controles++;
  if (controles > amostra.length / 100) return false;
  return amostra[inicioDoConteudo(amostra)] !== 0x3c;
}

/**
 * SPED (EFD, ECD, ECF): texto em linhas `|registro|campo|…|`, e a primeira é
 * sempre o registro 0000 (abertura do arquivo). Vem em UTF-8 ou Latin-1 — os
 * dois passam por `ehTexto`, que não olha acento.
 */
function ehSped(bytes: Uint8Array): boolean {
  const i = inicioDoConteudo(bytes);
  return comecaCom(bytes, [0x7c, 0x30, 0x30, 0x30, 0x30, 0x7c], i) && ehTexto(bytes);
}

/**
 * O começo de algo que roda ou que o navegador interpretaria: executável do
 * Windows (MZ), do Linux (ELF), do Mac (Mach-O, e o "fat" que é também o
 * .class do Java), script com `#!`, e marcação (`<`, com ou sem BOM UTF-16 —
 * o XML de verdade já foi reconhecido antes).
 */
function pareceAtivo(bytes: Uint8Array): boolean {
  const assinaturas = [
    [0x4d, 0x5a], // MZ
    [0x7f, 0x45, 0x4c, 0x46], // ELF
    [0xfe, 0xed, 0xfa, 0xce],
    [0xfe, 0xed, 0xfa, 0xcf],
    [0xce, 0xfa, 0xed, 0xfe],
    [0xcf, 0xfa, 0xed, 0xfe],
    [0xca, 0xfe, 0xba, 0xbe],
    [0x23, 0x21], // #!
  ];
  if (assinaturas.some((a) => comecaCom(bytes, a))) return true;
  const semUtf16 = comecaCom(bytes, [0xff, 0xfe]) || comecaCom(bytes, [0xfe, 0xff]) ? bytes.subarray(2) : bytes;
  const semNulos = semUtf16.subarray(0, 64).filter((b) => b !== 0);
  return semNulos[inicioDoConteudo(semNulos)] === 0x3c;
}

/** O extrato em HTML é lido inteiro para conferir; acima disto, não entra. */
const MAXIMO_DA_TABELA_EM_HTML = 5 * MB;

/**
 * O que não existe num extrato e que o navegador executaria, buscaria ou
 * enviaria: script, quadro, formulário, objeto, SVG, ligação externa,
 * redirecionamento, endereço `javascript:` e evento (`onclick=`).
 */
const ATIVO_NO_HTML = [
  /<\s*\/?\s*(?:script|i?frame|frameset|object|embed|applet|form|svg|math|base|link|portal|template)\b/i,
  /http-equiv\s*=\s*["']?\s*refresh/i,
  /(?:java|vb)script\s*:/i,
  /[\s"'/]on[a-z]+\s*=/i,
];

/**
 * Extrato de banco em .xls que é uma tabela HTML por dentro (16/12/2026,
 * BUG-1392): o Itaú gera assim a conta garantida e a aplicação, e o Excel abre.
 * Só com o nome `.xls`, só com tabela de verdade, e nunca com algo ativo.
 * Continua só para baixar, como `.xls`: nunca é servido como página.
 */
function ehTabelaDoExcelEmHtml(ext: string, bytes: Uint8Array): boolean {
  if (ext !== "xls" || bytes.length > MAXIMO_DA_TABELA_EM_HTML || bytes.includes(0)) return false;
  if (bytes[inicioDoConteudo(bytes)] !== 0x3c) return false;
  // Latin-1: um caractere por byte, qualquer que seja a codificação do arquivo.
  const html = new TextDecoder("latin1").decode(bytes);
  if (!/^(?:ï»¿)?\s*<(?:!doctype\s+html|html)\b/i.test(html)) return false;
  if (!/<table\b/i.test(html) || !/<td\b/i.test(html)) return false;
  return !ATIVO_NO_HTML.some((r) => r.test(html));
}

/**
 * CSV com caracteres nulos soltos (16/12/2026, BUG-1392): o Nubank exporta
 * assim o "•" que esconde o CPF no Pix. Entra quando a primeira linha é um
 * cabeçalho limpo, com separador, e o resto tem no máximo 5% de controles —
 * um binário não passa em nenhum dos dois.
 */
function ehCsvComNulos(ext: string, bytes: Uint8Array): boolean {
  if (ext !== "csv" || pareceAtivo(bytes)) return false;
  const amostra = bytes.subarray(0, 4096);
  const fim = amostra.indexOf(0x0a);
  if (fim < 1) return false;
  const cabecalho = amostra.subarray(0, fim);
  if (!ehTexto(cabecalho) || ![0x2c, 0x3b, 0x09].some((s) => cabecalho.includes(s))) return false;
  let controles = 0;
  for (const b of amostra) if (b < 0x20 && !CONTROLE_DE_TEXTO.has(b)) controles++;
  return controles <= amostra.length / 20;
}

/** Até onde os leitores de PDF procuram o `%PDF-`. */
const ALCANCE_DO_CABECALHO_PDF = 1024;
const CABECALHO_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

/**
 * PDF com lixo antes do `%PDF-` (16/12/2026): o site do FGTS gera a procuração
 * com 21 bytes na frente, e os leitores abrem, porque procuram o cabeçalho nos
 * primeiros 1024 bytes. Só vale com o nome `.pdf`, e nunca quando o começo é de
 * outra coisa: o que roda ou vira página (`pareceAtivo`) e ZIP, OLE e RTF, que
 * seguem a regra deles.
 */
function ehPdfComLixoAntes(ext: string, bytes: Uint8Array): boolean {
  if (ext !== "pdf" || pareceAtivo(bytes) || [ZIP, OLE, RTF].some((a) => comecaCom(bytes, a))) return false;
  const ultimo = Math.min(bytes.length, ALCANCE_DO_CABECALHO_PDF) - CABECALHO_PDF.length;
  for (let i = 1; i <= ultimo; i++) if (comecaCom(bytes, CABECALHO_PDF, i)) return true;
  return false;
}

/** O tipo real do arquivo, ou `null` quando não é nenhum dos aceitos. */
export function tipoNoDrive(nome: string, bytes: Uint8Array): TipoNoDrive | null {
  const basico = tipoPelosBytes(bytes);
  if (basico) return { mime: basico.mime, ext: basico.ext, previa: basico.ext !== "xml" };

  if (comecaCom(bytes, [0x47, 0x49, 0x46, 0x38])) return { mime: "image/gif", ext: "gif", previa: true };
  if (
    comecaCom(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp", previa: true };
  }

  const ext = extensaoDoNome(nome);
  if (ehPdfComLixoAntes(ext, bytes)) return { mime: "application/pdf", ext: "pdf", previa: true };
  // Antes do ZIP e do OLE: a cópia de segurança de um programa da Receita pode
  // ser um deles por dentro, e precisa voltar com a extensão que o programa abre.
  if (DA_RECEITA.has(ext)) {
    return pareceAtivo(bytes) ? null : { mime: "application/octet-stream", ext, previa: false };
  }
  if (comecaCom(bytes, ZIP)) {
    const e = ext in DENTRO_DE_ZIP ? ext : "zip";
    return { mime: DENTRO_DE_ZIP[e], ext: e, previa: false };
  }
  if (comecaCom(bytes, OLE)) {
    return ext in DENTRO_DE_OLE ? { mime: DENTRO_DE_OLE[ext], ext, previa: false } : null;
  }
  // Pela assinatura, qualquer que seja o nome: sem esta linha, o RTF (texto por
  // dentro) viraria .txt. Não confere `ehTexto`: o RTF pode levar um trecho
  // binário (`\bin`), e o começo `{\rtf` já não é de executável nem de página.
  if (comecaCom(bytes, RTF)) return { mime: "application/rtf", ext: "rtf", previa: false };
  if (ext === "sped" && ehSped(bytes)) return { mime: "text/plain", ext: "sped", previa: false };
  if (ehTexto(bytes)) {
    const e = ext in TEXTO ? ext : "txt";
    return { mime: TEXTO[e], ext: e, previa: false };
  }
  if (ehCsvComNulos(ext, bytes)) return { mime: TEXTO.csv, ext: "csv", previa: false };
  if (ehTabelaDoExcelEmHtml(ext, bytes)) return { mime: DENTRO_DE_OLE.xls, ext: "xls", previa: false };
  return null;
}

/** Para o `accept` do campo — conveniência de tela; quem decide é `tipoNoDrive`. */
export const ACCEPT_DO_DRIVE = [
  ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".xml", ".rtf", ".sped",
  ...Object.keys(DENTRO_DE_ZIP).map((e) => `.${e}`),
  ...Object.keys(DENTRO_DE_OLE).map((e) => `.${e}`),
  ...Object.keys(TEXTO).map((e) => `.${e}`),
  ...[...DA_RECEITA].map((e) => `.${e}`),
].join(",");

export type ArquivoValidado =
  | { ok: true; nome: string; tipo: TipoNoDrive; tamanho: number }
  | { ok: false; erro: string };

/**
 * Confere um arquivo recebido: tamanho, assinatura e nome. O limite padrão é o
 * do disco; os Arquivos passam o deles (`tamanhoMaximoNoDrive()`).
 */
export function validarArquivoDoDrive(nome: string, bytes: Uint8Array, limite = TAMANHO_MAXIMO_NO_DISCO): ArquivoValidado {
  const rotulo = nome.split(/[\\/]/).pop()?.trim().slice(0, 120) || "arquivo";
  if (bytes.length === 0) return { ok: false, erro: `${rotulo}: arquivo vazio.` };
  if (bytes.length > limite) return { ok: false, erro: `${rotulo}: acima do limite de ${rotuloDoLimite(limite)}.` };
  const tipo = tipoNoDrive(nome, bytes);
  if (!tipo) {
    return {
      ok: false,
      erro: `${rotulo}: formato não aceito. Envie PDF, imagem, XML, Word, Excel, RTF, ZIP, texto (TXT, CSV, OFX, SPED) ou arquivo da Receita (REC, DEC, DBK).`,
    };
  }
  return { ok: true, nome: sanearNomeDoArquivo(nome, tipo.ext), tipo, tamanho: bytes.length };
}
