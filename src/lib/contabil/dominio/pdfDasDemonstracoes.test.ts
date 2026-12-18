// O PDF das demonstrações (FUN-1467): sai, com as seções em páginas próprias, e o nome do arquivo não
// leva caractere que o Windows recusa. Dados fictícios.

import { describe, expect, test } from "vitest";
import { PDFDocument } from "pdf-lib";
import { montarDemonstracoes } from "./demonstracoes";
import { blocosDasDemonstracoes, nomeDoPdf, pdfDasDemonstracoes } from "./pdfDasDemonstracoes";
import type { ContaDoBalancete } from "./regras";

const c = (classificacao: string, descricao: string, anterior: number, atual: number): ContaDoBalancete => ({
  codigo: null,
  classificacao,
  descricao,
  saldoAnterior: anterior,
  debito: Math.max(atual - anterior, 0),
  credito: Math.max(anterior - atual, 0),
  saldoAtual: atual,
});

const CONTAS = [
  c("1.1.1", "DISPONÍVEL", 1000, 1500),
  c("1.1.1.01", "Caixa", 1000, 1500),
  c("2.3.1.01", "Capital social", -1000, -1000),
  c("3.1.1.01", "Receita de serviços", 0, -500),
];

describe("PDF das demonstrações", () => {
  test("sai um PDF com o Balanço, a DRE, a DFC/DLPA e o balancete em páginas próprias", async () => {
    const d = montarDemonstracoes(CONTAS, null);
    const bytes = await pdfDasDemonstracoes(d, {
      escritorio: { nome: "Escritório Exemplo", logo: null, cor: "#1F5EEA" },
      empresa: { nome: "Empresa Fictícia Ltda", documento: "00.000.000/0001-00" },
      competencia: "2026-03",
      periodo: "01/03/2026 a 31/03/2026",
      contador: { nome: null, crc: null },
      geradoEm: new Date("2026-04-02T12:00:00Z"),
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const lido = await PDFDocument.load(bytes);
    expect(lido.getPageCount()).toBe(4);
    expect(blocosDasDemonstracoes(d).filter((b) => b.tipo === "assinatura")).toHaveLength(3);
  });

  test("logo inválido não derruba o PDF", async () => {
    const d = montarDemonstracoes(CONTAS, null);
    const bytes = await pdfDasDemonstracoes(d, {
      escritorio: { nome: "Escritório", logo: { bytes: new Uint8Array([1, 2, 3]), tipo: "png" }, cor: null },
      empresa: { nome: "Empresa", documento: null },
      competencia: "2026-03",
      periodo: null,
      contador: { nome: "Contador Exemplo", crc: "SP-000000/O-0" },
      geradoEm: new Date(),
    });
    expect(bytes.length).toBeGreaterThan(1000);
  });

  test("nome do arquivo", () => {
    expect(nomeDoPdf('Empresa: A/B "teste"', "2026-03")).toBe("Demonstrações contábeis - Empresa A B teste - 03-2026.pdf");
  });
});
