import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { extractTextItems } from "unpdf";
import {
  ACCEPT_DO_DRIVE,
  TAMANHO_MAXIMO_NO_BUCKET,
  TAMANHO_MAXIMO_NO_DISCO,
  tipoNoDrive,
  validarArquivoDoDrive,
} from "./tipoDoArquivo";

const texto = (s: string) => new TextEncoder().encode(s);
const bytes = (...b: number[]) => new Uint8Array(b);
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00);
const OLE = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00);

// PDF com lixo antes do cabeçalho (16/12/2026): a procuração gerada pelo site do
// FGTS vem com 21 bytes na frente. Aqui, só bytes inventados.
describe("PDF com lixo antes do %PDF-", () => {
  const LIXO = bytes(0x75, 0xab, 0x5a, 0x01, 0xaa, 0x69, ...Array.from({ length: 15 }, (_, i) => i));
  const junta = (...partes: Uint8Array[]) => new Uint8Array(partes.flatMap((p) => [...p]));
  const PDF = texto("%PDF-1.7\n1 0 obj");

  it("com o nome .pdf, aceita até 1024 bytes e guarda como veio", () => {
    const arquivo = junta(LIXO, PDF);
    expect(LIXO).toHaveLength(21);
    expect(tipoNoDrive("Procuração.PDF", arquivo)).toEqual({ mime: "application/pdf", ext: "pdf", previa: true });
    expect(validarArquivoDoDrive("Procuração.pdf", arquivo)).toMatchObject({ ok: true, tamanho: arquivo.length });
    expect(tipoNoDrive("x.pdf", junta(new Uint8Array(1019), PDF))).toMatchObject({ ext: "pdf" });
  });

  it("recusa o cabeçalho depois dos 1024 bytes e o mesmo conteúdo sem .pdf", () => {
    expect(tipoNoDrive("x.pdf", junta(new Uint8Array(1020), PDF))).toBeNull();
    expect(tipoNoDrive("x.pdf", junta(new Uint8Array(1500), PDF))).toBeNull();
    for (const nome of ["procuracao", "procuracao.bin", "procuracao.txt"]) expect(tipoNoDrive(nome, junta(LIXO, PDF))).toBeNull();
  });

  it("recusa página, executável e script com %PDF- dentro; ZIP continua ZIP", () => {
    expect(tipoNoDrive("x.pdf", texto("<html><body>%PDF-1.7</body></html>"))).toBeNull();
    expect(tipoNoDrive("x.pdf", texto("\n <!DOCTYPE html>%PDF-1.7"))).toBeNull();
    expect(tipoNoDrive("x.pdf", junta(bytes(0x4d, 0x5a, 0x90, 0x00), PDF))).toBeNull();
    expect(tipoNoDrive("x.pdf", junta(bytes(0x7f, 0x45, 0x4c, 0x46, 0x00), PDF))).toBeNull();
    expect(tipoNoDrive("x.pdf", texto("#!/bin/sh\x00\n%PDF-1.7"))).toBeNull();
    expect(tipoNoDrive("x.pdf", junta(ZIP, PDF))).toMatchObject({ ext: "zip" });
  });

  it("a leitura do texto funciona com esse começo", async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText("Documento de teste");
    const arquivo = junta(LIXO, await doc.save());
    expect(tipoNoDrive("x.pdf", arquivo)).toMatchObject({ ext: "pdf" });
    const { items } = await extractTextItems(arquivo);
    expect(items.flat().map((i) => i.str).join(" ")).toContain("Documento de teste");
  });
});

describe("tipoNoDrive", () => {
  it("reconhece PDF, imagem e XML pelos bytes, como os anexos", () => {
    expect(tipoNoDrive("x.pdf", texto("%PDF-1.7"))).toMatchObject({ ext: "pdf", previa: true });
    expect(tipoNoDrive("x", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toMatchObject({ ext: "png", previa: true });
    expect(tipoNoDrive("x", bytes(0xff, 0xd8, 0xff, 0xe0))).toMatchObject({ ext: "jpg", previa: true });
    expect(tipoNoDrive("nota.xml", texto('<?xml version="1.0"?><nfeProc/>'))).toMatchObject({ ext: "xml", previa: false });
    expect(tipoNoDrive("x.gif", texto("GIF89a..."))).toMatchObject({ ext: "gif", previa: true });
    expect(tipoNoDrive("x.webp", texto("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toMatchObject({ ext: "webp", previa: true });
  });

  it("ZIP por dentro: Word, Excel e cia. pela extensão; sem extensão conhecida, é zip", () => {
    expect(tipoNoDrive("contrato.docx", ZIP)).toMatchObject({ ext: "docx", previa: false });
    expect(tipoNoDrive("Folha.XLSX", ZIP)).toMatchObject({ ext: "xlsx" });
    expect(tipoNoDrive("pacote.zip", ZIP)).toMatchObject({ ext: "zip", mime: "application/zip" });
    expect(tipoNoDrive("disfarce.pdf", ZIP)).toMatchObject({ ext: "zip" });
  });

  it("Office antigo só entra com a extensão certa", () => {
    expect(tipoNoDrive("planilha.xls", OLE)).toMatchObject({ ext: "xls" });
    expect(tipoNoDrive("carta.doc", OLE)).toMatchObject({ ext: "doc" });
    expect(tipoNoDrive("misterio.bin", OLE)).toBeNull();
  });

  it("texto: CSV, OFX e arquivo do banco pela extensão; o resto vira txt", () => {
    expect(tipoNoDrive("extrato.ofx", texto("OFXHEADER:100\nDATA:OFXSGML"))).toMatchObject({ ext: "ofx" });
    expect(tipoNoDrive("lancamentos.csv", texto("data;valor\n01/10;10,00"))).toMatchObject({ ext: "csv", mime: "text/csv" });
    expect(tipoNoDrive("CB0910.RET", texto("02RETORNO01COBRANCA"))).toMatchObject({ ext: "ret" });
    expect(tipoNoDrive("leia.md", texto("# título"))).toMatchObject({ ext: "txt" });
  });

  it("recusa HTML e SVG, mesmo com nome de texto", () => {
    expect(tipoNoDrive("pagina.txt", texto("<html><script>alert(1)</script>"))).toBeNull();
    expect(tipoNoDrive("logo.svg", texto('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toMatchObject({ ext: "xml" });
    expect(tipoNoDrive("nota.txt", texto("  \n<!DOCTYPE html>"))).toBeNull();
  });

  it("recusa binário desconhecido (executável)", () => {
    expect(tipoNoDrive("setup.exe", bytes(0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00))).toBeNull();
  });
});

// Extratos de banco recusados na carga da pasta de rede (16/12/2026, BUG-1392).
// Aqui, só conteúdo inventado no formato que o banco gera.
describe("extrato em .xls que é uma tabela HTML", () => {
  const XLS = { mime: "application/vnd.ms-excel", ext: "xls", previa: false };
  const tabela = (extra = "") =>
    texto(`<html>\n<head><style>td {mso-number-format:General;}</style>${extra}</head><body><table><tr><td>01/02</td><td>10,00</td></tr></table></body></html>`);

  it("entra como .xls, só para baixar", () => {
    expect(tipoNoDrive("extrato.xls", tabela())).toEqual(XLS);
    expect(tipoNoDrive("EXTRATO.pdf.XLS", tabela('<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">'))).toEqual(XLS);
    expect(tipoNoDrive("x.xls", texto("\uFEFF\n<!DOCTYPE html><table><tr><td>1</td></tr></table>"))).toEqual(XLS);
    // Acento em Latin-1, que não é UTF-8 válido.
    expect(tipoNoDrive("x.xls", new Uint8Array([...texto("<html><table><tr><td>Aplica"), 0xe7, 0xe3, ...texto("o</td></tr></table></html>")]))).toEqual(XLS);
  });

  it("com qualquer coisa ativa, continua recusado", () => {
    for (const ativo of [
      "<script>alert(1)</script>",
      "<SCRIPT src=x></SCRIPT>",
      '<iframe src="x"></iframe>',
      '<frameset><frame src="sheet001.htm"></frameset>',
      "<object data=x></object>",
      '<form action="x"></form>',
      "<svg/onload=alert(1)>",
      '<link rel="stylesheet" href="x">',
      '<meta http-equiv="refresh" content="0;url=x">',
      '<a href="javascript:alert(1)">x</a>',
      '<img src="x" onerror="alert(1)">',
      '<img src="x"onerror=alert(1)>',
    ]) {
      expect(tipoNoDrive("extrato.xls", tabela(ativo)), ativo).toBeNull();
    }
  });

  it("só vale com o nome .xls, com tabela e até 5 MB", () => {
    for (const nome of ["extrato.txt", "extrato.html", "extrato.xlsx", "extrato.doc", "extrato.pdf", "extrato"]) {
      expect(tipoNoDrive(nome, tabela()), nome).toBeNull();
    }
    expect(tipoNoDrive("x.xls", texto("<html><body>oi</body></html>"))).toBeNull();
    const grande = new Uint8Array(5 * 1024 * 1024 + 1).fill(0x20);
    grande.set(tabela());
    expect(tipoNoDrive("x.xls", grande)).toBeNull();
  });
});

describe("CSV com caracteres nulos soltos", () => {
  const CSV = { mime: "text/csv", ext: "csv", previa: false };
  // O "•" que chega quebrado: 0x22 seguido de nulo.
  const PIX = 'Pix - CLIENTE EXEMPLO - b\0"b\0"b\0".000.000-b\0"b\0" - BANCO EXEMPLO - agencia 1, conta 2';
  const extrato = texto("Data,Valor,Identificador,Descrição\n" + `01/02/2026,10.00,abc-123,${PIX}. Transferência recebida pelo Pix.\n`.repeat(20));

  it("entra como .csv", () => {
    expect(extrato.includes(0)).toBe(true);
    expect(tipoNoDrive("NUBANK.csv", extrato)).toEqual(CSV);
    expect(validarArquivoDoDrive("NUBANK.csv", extrato)).toMatchObject({ ok: true, tamanho: extrato.length });
  });

  it("só vale com o nome .csv", () => {
    for (const nome of ["NUBANK.txt", "NUBANK.ofx", "NUBANK"]) expect(tipoNoDrive(nome, extrato), nome).toBeNull();
  });

  it("recusa binário, página e cabeçalho sujo com nome de .csv", () => {
    expect(tipoNoDrive("x.csv", bytes(0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00))).toBeNull();
    expect(tipoNoDrive("x.csv", texto("<html>a,b\n\0"))).toBeNull();
    expect(tipoNoDrive("x.csv", texto("Da\0ta,Valor\n1,2\n"))).toBeNull();
    expect(tipoNoDrive("x.csv", texto("sem separador\n1\0 2\n"))).toBeNull();
    expect(tipoNoDrive("x.csv", texto("a,b\n" + "1\0".repeat(200)))).toBeNull();
  });
});

// Tipos novos de 11/12/2026 (MIG-1120, passo D): só para baixar, sem prévia.
const EXE = bytes(0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00);
const ELF = bytes(0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00);

describe("tipoNoDrive: RTF", () => {
  it("reconhece pelo começo {\\rtf, qualquer que seja o nome", () => {
    const rtf = texto("{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Arial;}} Contrato}");
    expect(tipoNoDrive("contrato.rtf", rtf)).toEqual({ mime: "application/rtf", ext: "rtf", previa: false });
    expect(tipoNoDrive("contrato.doc", rtf)).toMatchObject({ ext: "rtf" });
    expect(validarArquivoDoDrive("Contrato.RTF", rtf)).toMatchObject({ ok: true, nome: "Contrato.rtf" });
  });

  it("recusa executável e HTML com nome de .rtf", () => {
    expect(tipoNoDrive("contrato.rtf", EXE)).toBeNull();
    expect(tipoNoDrive("contrato.rtf", texto("<html><script>alert(1)</script></html>"))).toBeNull();
  });
});

describe("tipoNoDrive: XLSM", () => {
  it("é ZIP por dentro e mantém a extensão, sem prévia", () => {
    expect(tipoNoDrive("Folha com macro.xlsm", ZIP)).toEqual({
      mime: "application/vnd.ms-excel.sheet.macroEnabled.12",
      ext: "xlsm",
      previa: false,
    });
  });

  it("recusa executável e HTML com nome de .xlsm", () => {
    expect(tipoNoDrive("planilha.xlsm", EXE)).toBeNull();
    expect(tipoNoDrive("planilha.xlsm", texto("<!DOCTYPE html><html></html>"))).toBeNull();
  });
});

describe("tipoNoDrive: arquivos da Receita (REC, DEC, DBK)", () => {
  it("entram pela extensão, texto ou binário, sem prévia", () => {
    expect(tipoNoDrive("12345678901-IRPF-A-2026-2025-ORIGI.REC", texto("IRPF    2026202512345678901"))).toEqual({
      mime: "application/octet-stream",
      ext: "rec",
      previa: false,
    });
    expect(tipoNoDrive("declaracao.DEC", bytes(0x01, 0x00, 0x9a, 0xff, 0x10, 0x20))).toMatchObject({ ext: "dec", previa: false });
    // A cópia de segurança pode ser um ZIP por dentro e volta como .dbk, não .zip.
    expect(tipoNoDrive("copia.dbk", ZIP)).toMatchObject({ ext: "dbk" });
    expect(validarArquivoDoDrive("C:\\Receita\\recibo.REC", texto("IRPF"))).toMatchObject({ ok: true, nome: "recibo.rec" });
  });

  it("recusa executável renomeado, script e página", () => {
    for (const ext of ["rec", "dec", "dbk"]) {
      expect(tipoNoDrive(`x.${ext}`, EXE)).toBeNull();
      expect(tipoNoDrive(`x.${ext}`, ELF)).toBeNull();
      expect(tipoNoDrive(`x.${ext}`, bytes(0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00))).toBeNull();
      expect(tipoNoDrive(`x.${ext}`, texto("#!/bin/sh\nrm -rf /"))).toBeNull();
      expect(tipoNoDrive(`x.${ext}`, texto("\uFEFF  <html><body>oi</body></html>"))).toBeNull();
    }
    // HTML em UTF-16 (com BOM e um byte nulo entre as letras).
    expect(tipoNoDrive("x.rec", bytes(0xff, 0xfe, 0x3c, 0x00, 0x68, 0x00, 0x74, 0x00))).toBeNull();
  });

  it("PDF com nome de .rec continua PDF: o tipo é o dos bytes", () => {
    expect(tipoNoDrive("recibo.rec", texto("%PDF-1.7"))).toMatchObject({ ext: "pdf" });
  });
});

describe("tipoNoDrive: SPED", () => {
  const sped = "|0000|017|0|01012025|31012025|EMPRESA TESTE|00000000000000||SP||||A|1|\n|0001|0|\n";

  it("texto que começa no registro 0000, com a extensão .sped", () => {
    expect(tipoNoDrive("EFD.sped", texto(sped))).toEqual({ mime: "text/plain", ext: "sped", previa: false });
    expect(tipoNoDrive("EFD.SPED", texto(`\uFEFF${sped}`))).toMatchObject({ ext: "sped" });
    // Latin-1: "AÇÃO" com um byte por letra acentuada.
    const latin1 = Uint8Array.from([...texto("|0000|017|"), 0x41, 0xc7, 0xc3, 0x4f, ...texto("|\n")]);
    expect(tipoNoDrive("EFD.sped", latin1)).toMatchObject({ ext: "sped" });
  });

  it("o SPED salvo como .txt segue .txt; .sped que não é SPED vira .txt", () => {
    expect(tipoNoDrive("EFD.txt", texto(sped))).toMatchObject({ ext: "txt" });
    expect(tipoNoDrive("notas.sped", texto("só um texto"))).toMatchObject({ ext: "txt" });
  });

  it("recusa executável e HTML com nome de .sped", () => {
    expect(tipoNoDrive("EFD.sped", EXE)).toBeNull();
    expect(tipoNoDrive("EFD.sped", texto("<html><script>alert(1)</script>"))).toBeNull();
  });
});

describe("ACCEPT_DO_DRIVE", () => {
  it("lista os tipos novos para o seletor de arquivos", () => {
    for (const ext of [".rtf", ".xlsm", ".rec", ".dec", ".dbk", ".sped"]) expect(ACCEPT_DO_DRIVE.split(",")).toContain(ext);
  });
});

describe("validarArquivoDoDrive", () => {
  it("dá nome com a extensão do tipo conferido", () => {
    const r = validarArquivoDoDrive("C:\\Users\\ana\\Contrato social.DOCX", ZIP);
    expect(r).toMatchObject({ ok: true, nome: "Contrato social.docx" });
  });

  it("recusa vazio, acima do limite e formato não aceito", () => {
    expect(validarArquivoDoDrive("a.pdf", new Uint8Array(0)).ok).toBe(false);
    const grande = new Uint8Array(TAMANHO_MAXIMO_NO_DISCO + 1);
    grande.set(texto("%PDF-"));
    expect(validarArquivoDoDrive("a.pdf", grande)).toEqual({ ok: false, erro: "a.pdf: acima do limite de 10 MB." });
    expect(validarArquivoDoDrive("a.exe", bytes(0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00)).ok).toBe(false);
  });

  it("o limite é o que vier: 100 MB com o bucket", () => {
    const grande = new Uint8Array(TAMANHO_MAXIMO_NO_DISCO + 1);
    grande.set(texto("%PDF-"));
    expect(validarArquivoDoDrive("a.pdf", grande, TAMANHO_MAXIMO_NO_BUCKET)).toMatchObject({ ok: true });
    expect(validarArquivoDoDrive("a.pdf", grande.subarray(0, 2 * 1024 * 1024), 1024 * 1024)).toEqual({
      ok: false,
      erro: "a.pdf: acima do limite de 1 MB.",
    });
  });

  it("binário sem byte nulo no começo também não passa por texto", () => {
    const controle = Uint8Array.from({ length: 200 }, (_, i) => (i % 3 === 0 ? 0x01 : 0x41));
    expect(validarArquivoDoDrive("dados.txt", controle).ok).toBe(false);
  });
});
