import { describe, expect, it } from "vitest";
import { chaveValida, csvDaConferencia, extrairChaves, partesDaChave, resumirConferencia, situacaoDaChave, temXmlNoAcervo, type AchadoNoAcervo } from "./chaves";

// Conferir uma lista de chaves (04/12/2026, MIG-1056, fase 4). Chaves de exemplo, com o dígito certo.
const NFE_A = "41261111222333000181550010000182041000000197";
const NFE_B = "41261111222333000181550010000182311000000208";
const CTE_FORA = "35261099888777000100570010000000771000000128";
const NFE_FORA = "41251055444333000199550010000004011000000316";
const ERRADA = NFE_A.slice(0, 43) + "0";

describe("extrair as chaves de qualquer texto", () => {
  it("acha as de 44 dígitos, sem repetir e na ordem, no retorno da SEFAZ, em coluna colada e em XML", () => {
    const texto = [
      `Chave:'${NFE_A}' rejeitada`,
      `${NFE_B};R$ 10,00`,
      `<chNFe>${NFE_A}</chNFe>`,
      "4126 1111 2223 3300 0181 5500 1000 0182 0410 0000 0197",
      `${CTE_FORA}9`,
    ].join("\r\n");
    expect(extrairChaves(texto)).toEqual([NFE_A, NFE_B]);
  });
  it("duas linhas não viram uma chave só", () => {
    expect(extrairChaves(`${NFE_A.slice(0, 20)}\n${NFE_A.slice(20)}`)).toEqual([]);
  });
});

describe("a chave", () => {
  it("o dígito verificador (módulo 11)", () => {
    expect([NFE_A, NFE_B, CTE_FORA, NFE_FORA].every(chaveValida)).toBe(true);
    expect(chaveValida(ERRADA)).toBe(false);
    expect(chaveValida("123")).toBe(false);
  });
  it("modelo, mês, emitente, série e número saem da própria chave", () => {
    expect(partesDaChave(NFE_A)).toEqual({ modelo: "NF-e", emissao: "11/2026", cnpjEmitente: "11222333000181", serie: "1", numero: "18204" });
    expect(partesDaChave(CTE_FORA).modelo).toBe("CT-e");
  });
  it("tem XML: a do motor com o XML guardado e a da Entrada de XML; o índice sem XML e o Omie, não", () => {
    expect(temXmlNoAcervo({ origin: "SPED", renderizavel: true })).toBe(true);
    expect(temXmlNoAcervo({ origin: "UPLOAD", renderizavel: true })).toBe(true);
    expect(temXmlNoAcervo({ origin: "SPED", renderizavel: false })).toBe(false);
    expect(temXmlNoAcervo({ origin: "OMIE", renderizavel: false })).toBe(false);
  });
  it("a situação: inválida antes de tudo; com XML, no sistema; sem, só no catálogo", () => {
    const comXml: AchadoNoAcervo = { comXml: true, cancelada: false, emitente: "Exemplo" };
    expect(situacaoDaChave(ERRADA, comXml)).toBe("chave_invalida");
    expect(situacaoDaChave(NFE_A, comXml)).toBe("no_sistema");
    expect(situacaoDaChave(NFE_A, { ...comXml, comXml: false })).toBe("so_catalogo");
    expect(situacaoDaChave(NFE_A, undefined)).toBe("nao_encontrada");
  });
});

describe("o resultado da conferência", () => {
  const achados = new Map<string, AchadoNoAcervo>([
    [NFE_A, { comXml: true, cancelada: true, emitente: "Exemplo Comércio Ltda" }],
    [NFE_B, { comXml: false, cancelada: false, emitente: "Exemplo Comércio Ltda" }],
  ]);
  const r = resumirConferencia([NFE_A, NFE_B, CTE_FORA, NFE_FORA, ERRADA], achados, new Set(["55444333"]), new Map([["55444333000199", "Filial Exemplo"]]));
  it("conta por situação e as canceladas", () => {
    expect(r.total).toBe(5);
    expect(r.contagem).toEqual({ no_sistema: 1, so_catalogo: 1, nao_encontrada: 2, chave_invalida: 1 });
    expect(r.canceladas).toBe(1);
  });
  it("junta as não encontradas por emitente, mês e modelo, marcando as do grupo", () => {
    expect(r.faltantes.map((f) => [f.cnpjEmitente, f.emissao, f.modelo, f.quantidade, f.doGrupo, f.emitente])).toEqual([
      ["55444333000199", "10/2025", "NF-e", 1, true, "Filial Exemplo"],
      ["99888777000100", "10/2026", "CT-e", 1, false, ""],
    ]);
  });
  it("o CSV leva a chave protegida para o Excel, com BOM e ponto e vírgula", () => {
    const csv = csvDaConferencia(r.linhas.slice(0, 1));
    expect(csv.startsWith("﻿chave;situacao;")).toBe(true);
    expect(csv.split("\r\n")[1]).toBe(`="${NFE_A}";No sistema;NF-e;11/2026;11222333000181;Exemplo Comércio Ltda;1;18204;sim`);
  });
});
