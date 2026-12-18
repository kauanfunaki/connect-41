import { describe, expect, test } from "vitest";
import {
  DIAS_DO_PORTAL,
  dentroDaJanelaDoPortal,
  ehArquivoDeExtrato,
  extensaoDoNome,
  faltamImportar,
  inicioDaJanelaDoPortal,
  pareceExtratoDoCliente,
  resumoDaImportacao,
} from "./extratoDosArquivos";

// O extrato tirado dos Arquivos (18/12/2026, FUN-1462): filtro de extensão, critério do envio do cliente,
// janela do portal e o que falta importar.

describe("extensão do extrato", () => {
  test("lê a extensão em minúsculas, sem o ponto", () => {
    expect(extensaoDoNome("Extrato.OFX")).toBe("ofx");
    expect(extensaoDoNome("conta.2026.xlsx")).toBe("xlsx");
    expect(extensaoDoNome("sem extensao")).toBe("");
    expect(extensaoDoNome("termina.")).toBe("");
  });

  test("só OFX, PDF e as planilhas que o envio lê", () => {
    for (const n of ["a.ofx", "a.OFX", "a.pdf", "a.xlsx", "a.xlsm", "a.xls", "a.csv"]) expect(ehArquivoDeExtrato(n)).toBe(true);
    for (const n of ["a.docx", "a.png", "a.zip", "a.txt", "a.xml", "ofx", "extrato"]) expect(ehArquivoDeExtrato(n)).toBe(false);
  });
});

describe("critério do extrato enviado pelo cliente", () => {
  test("OFX é sempre extrato, com qualquer nome e pasta", () => {
    expect(pareceExtratoDoCliente("arquivo.ofx")).toBe(true);
    expect(pareceExtratoDoCliente("123.OFX", ["Enviados pelo cliente"])).toBe(true);
  });

  test("PDF e planilha só com 'extrato' no nome do arquivo, sem acento nem caixa", () => {
    expect(pareceExtratoDoCliente("EXTRATO março.pdf")).toBe(true);
    expect(pareceExtratoDoCliente("extratos_banco.xlsx")).toBe(true);
    expect(pareceExtratoDoCliente("Éxtrato conta.csv")).toBe(true);
    expect(pareceExtratoDoCliente("nota fiscal 123.pdf")).toBe(false);
    expect(pareceExtratoDoCliente("guia DAS.pdf", ["Enviados pelo cliente"])).toBe(false);
  });

  test("ou com 'extrato' no nome de uma pasta do caminho", () => {
    expect(pareceExtratoDoCliente("itau marco.pdf", ["Contábil", "Extratos 2026"])).toBe(true);
    expect(pareceExtratoDoCliente("itau marco.pdf", ["Contábil", "Notas"])).toBe(false);
  });

  test("a palavra não salva extensão que o Contábil Core não lê", () => {
    expect(pareceExtratoDoCliente("extrato.docx")).toBe(false);
    expect(pareceExtratoDoCliente("foto.jpg", ["Extratos"])).toBe(false);
  });

  test("janela do portal: até DIAS_DO_PORTAL dias atrás", () => {
    const agora = new Date("2026-12-18T12:00:00Z");
    expect(dentroDaJanelaDoPortal(new Date("2026-12-01T00:00:00Z"), agora)).toBe(true);
    expect(dentroDaJanelaDoPortal(inicioDaJanelaDoPortal(agora), agora)).toBe(true);
    expect(dentroDaJanelaDoPortal(new Date(agora.getTime() - (DIAS_DO_PORTAL + 1) * 86_400_000), agora)).toBe(false);
  });
});

describe("deduplicação e resumo", () => {
  test("o já importado sai da lista do portal", () => {
    expect(faltamImportar([{ id: "a" }, { id: "b" }, { id: "c" }], new Set(["b"]))).toEqual([{ id: "a" }, { id: "c" }]);
  });

  test("o resumo depois de importar vários", () => {
    expect(resumoDaImportacao({ importados: 2, jaEstavam: 1, recusados: 0, aConfirmar: 0 })).toBe("2 arquivos importados, 1 já estava importado.");
    expect(resumoDaImportacao({ importados: 1, jaEstavam: 0, recusados: 2, aConfirmar: 1 })).toBe("1 arquivo importado, 1 espera a confirmação da conta, 2 recusados.");
    expect(resumoDaImportacao({ importados: 0, jaEstavam: 0, recusados: 0, aConfirmar: 0 })).toBe("Nada foi importado.");
  });
});
