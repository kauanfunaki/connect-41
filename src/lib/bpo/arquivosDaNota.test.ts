import { describe, expect, it } from "vitest";
import { arquivosDaNota, conteudoDoCampo, fonteDoArquivo, formatoDaUrl, lerObterNfe, linkDoOmie, nomeDoArquivo, type NotaParaArquivo } from "./arquivosDaNota";

// MEL-1293 (09/12/2026): de onde sai o PDF e o XML de cada nota das Notas
// emitidas. Dados de exemplo.

const CHAVE = "41261111222333000181550010000182041000000197";
const nota = (o: Partial<NotaParaArquivo> = {}): NotaParaArquivo => ({
  tipo: "NFE",
  numero: "18204",
  serie: "1",
  chave: CHAVE,
  renderizavel: true,
  spedTipo: null,
  spedIdentificador: null,
  omieIdNF: null,
  nfseUrl: null,
  ...o,
});

describe("fonteDoArquivo", () => {
  it("o SPED primeiro: a nota com o XML guardado no motor sai de lá, PDF e XML", () => {
    const n = nota({ spedTipo: "nfe", spedIdentificador: CHAVE, omieIdNF: "123" });
    expect(fonteDoArquivo(n, "pdf")).toBe("sped");
    expect(fonteDoArquivo(n, "xml")).toBe("sped");
  });
  it("o SPED só com o índice (sem XML) não serve: cai no Omie", () => {
    expect(fonteDoArquivo(nota({ spedTipo: "nfe", spedIdentificador: CHAVE, renderizavel: false, omieIdNF: "123" }), "xml")).toBe("omie_nfe");
  });
  it("NF-e e NFC-e lidas do Omie: ObterNfe pelo nIdNF", () => {
    expect(fonteDoArquivo(nota({ omieIdNF: "4567" }), "pdf")).toBe("omie_nfe");
    expect(fonteDoArquivo(nota({ tipo: "NFCE", omieIdNF: "4567" }), "xml")).toBe("omie_nfe");
    expect(fonteDoArquivo(nota({ omieIdNF: "abc" }), "xml")).toBeNull();
  });
  it("NFS-e emitida pelo Connect: o PDF pelo link do Omie; o XML não existe na API", () => {
    const n = nota({ tipo: "NFSE", chave: null, nfseUrl: "https://nfse.exemplo.gov.br/nota/1" });
    expect(fonteDoArquivo(n, "pdf")).toBe("link_nfse");
    expect(fonteDoArquivo(n, "xml")).toBeNull();
    expect(fonteDoArquivo(nota({ tipo: "NFSE", nfseUrl: "http://sem-tls.exemplo/1" }), "pdf")).toBeNull();
  });
  it("as opções da linha: disponível diz de onde vem; indisponível diz por quê", () => {
    const a = arquivosDaNota(nota({ tipo: "NFSE", chave: null }));
    expect(a.pdf.disponivel).toBe(false);
    expect(a.xml).toEqual({ disponivel: false, descricao: "O Omie não entrega o XML da NFS-e, e o SPED não tem esta nota com o XML." });
    expect(arquivosDaNota(nota({ omieIdNF: "1" })).pdf).toEqual({ disponivel: true, descricao: "Do Omie da empresa." });
  });
});

describe("o que o Omie devolve", () => {
  it("lerObterNfe: cXmlNfe e cPdf", () => {
    expect(lerObterNfe({ cXmlNfe: " <nfeProc/> ", cPdf: "https://app.omie.com.br/x.pdf" })).toEqual({ xml: "<nfeProc/>", pdf: "https://app.omie.com.br/x.pdf" });
    expect(lerObterNfe(null)).toEqual({ xml: null, pdf: null });
  });
  it("conteudoDoCampo: XML em texto, data:, base64 de PDF, link https; o resto é nulo", () => {
    const xml = conteudoDoCampo("<?xml version=\"1.0\"?><nfeProc/>");
    expect(xml?.tipo === "bytes" && new TextDecoder().decode(xml.bytes)).toBe("<?xml version=\"1.0\"?><nfeProc/>");
    const pdf = conteudoDoCampo(`data:application/pdf;base64,${Buffer.from("%PDF-1.4 exemplo").toString("base64")}`);
    expect(pdf?.tipo === "bytes" && Buffer.from(pdf.bytes).toString()).toBe("%PDF-1.4 exemplo");
    const puro = conteudoDoCampo(Buffer.from("%PDF-1.4").toString("base64"));
    expect(puro?.tipo === "bytes" && Buffer.from(puro.bytes).toString()).toBe("%PDF-1.4");
    expect(conteudoDoCampo("https://app.omie.com.br/danfe/1")).toEqual({ tipo: "link", url: "https://app.omie.com.br/danfe/1" });
    expect(conteudoDoCampo("http://inseguro/1")).toBeNull();
    expect(conteudoDoCampo("javascript:alert(1)")).toBeNull();
    expect(conteudoDoCampo("")).toBeNull();
  });
  it("linkDoOmie: só https e só endereço do Omie (o resto redireciona, sem o servidor buscar)", () => {
    expect(linkDoOmie("https://app.omie.com.br/api/danfe")).toBe(true);
    expect(linkDoOmie("https://omie.com.br/x")).toBe(true);
    expect(linkDoOmie("http://app.omie.com.br/x")).toBe(false);
    expect(linkDoOmie("https://omie.com.br.exemplo.com/x")).toBe(false);
    expect(linkDoOmie("https://usuario:senha@app.omie.com.br/x")).toBe(false);
    expect(linkDoOmie("https://169.254.169.254/latest")).toBe(false);
    expect(linkDoOmie("não é url")).toBe(false);
  });
});

describe("nome e formato", () => {
  it("nomeDoArquivo: a chave quando há; senão tipo, número e série", () => {
    expect(nomeDoArquivo(nota(), "xml")).toBe(`nfe-${CHAVE}.xml`);
    expect(nomeDoArquivo(nota({ tipo: "NFSE", chave: null, numero: "77", serie: "A/1" }), "pdf")).toBe("nfse-77-A_1.pdf");
  });
  it("formatoDaUrl: só pdf e xml", () => {
    expect(formatoDaUrl("pdf")).toBe("pdf");
    expect(formatoDaUrl("xml")).toBe("xml");
    expect(formatoDaUrl("zip")).toBeNull();
    expect(formatoDaUrl(null)).toBeNull();
  });
});
