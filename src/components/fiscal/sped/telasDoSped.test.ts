import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import type { ApuracaoLocal } from "@/lib/fiscal/sped/local/calculo";
import type { ProdutoFiscal } from "@/lib/fiscal/sped/local/dominio";
import { ProdutosDeEntrada, RegraEmVigor } from "./ClassificacaoDoSped";
import { ConferenciasDaApuracao, FaixaDaApuracao } from "./ApuracaoEmAbas";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const produto = (chave: string, mudanca: Partial<ProdutoFiscal> = {}): ProdutoFiscal => ({ chave, fornecedor: "11111111000191", codigo: chave, descricao: `Produto ${chave}`, ncm: "84213100", tipoItem: "07", cfop: "1556", valor: "10.00", icms: "1.20", decidido: false, simples: false, ocorrencias: 1, meses: {}, documentos: [], classificacao: null, creditoDecidido: null, ...mudanca });
const apuracao = (pendencias: string[]): ApuracaoLocal => ({ obrigacao: "icms_ipi", linhas: [], ajustes: [], pendencias, totalEntradas: "0.00", totalSaidas: "0.00", tributos: [{ tributo: "icms", debitos: "184.22", creditos: "96.41", saldoAnterior: "0.00", recolher: "87.81", transportar: "0.00" }] });

// Classificação (desenho C) e Apuração (desenho B) do SPED local, 04/12/2026, MIG-1056.
describe("Produtos de entrada", () => {
  const html = (pode = true) => renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(ProdutosDeEntrada, { produtos: [produto("a"), produto("b", { decidido: true, tipoItem: "08" })], documentos: [], pode, competencia: "2026-11", chaveDaSessao: `teste-${pode}`, executar: async () => ({}), onAbrirDocumento: () => {} })));
  it("abre no recorte A decidir, com a destinação do CFOP marcada e o produto como botão do painel", () => {
    const h = html();
    expect(h).toContain("A decidir");
    expect(h).toContain("Produto a");
    expect(h).not.toContain("Produto b");
    expect(h).toContain("Uso e consumo (do CFOP)");
    expect(h).toContain('aria-haspopup="dialog"');
  });
  it("sem permissão, as caixas de marcar ficam desabilitadas", () => {
    expect(html(false)).toMatch(/<input[^>]*disabled/);
  });
});

describe("A regra em vigor", () => {
  it("uma linha por CFOP e destinação", () => {
    const h = renderToStaticMarkup(React.createElement(RegraEmVigor, { produtos: [produto("a"), produto("b"), produto("c", { cfop: "2102", tipoItem: "00" })] }));
    expect(h).toContain("Destinação atribuída");
    expect(h).toContain("Mercadoria para revenda");
    expect(h).toContain("R$ 20,00");
  });
});

describe("Faixa da apuração", () => {
  it("conferências OK e o ICMS a recolher com débitos e créditos", () => {
    const h = renderToStaticMarkup(React.createElement(FaixaDaApuracao, { apuracao: apuracao([]), hrefConferencias: "/sped-fiscal/apuracao?vista=conferencias" }));
    expect(h).toContain("Conferências");
    expect(h).toContain("OK");
    expect(h).toContain("ICMS a recolher");
    expect(h).toContain("R$ 87,81");
    expect(h).toContain("Débitos R$ 184,22 · Créditos R$ 96,41");
  });
  it("com pendência, o número a resolver e o caminho da aba", () => {
    const h = renderToStaticMarkup(React.createElement(FaixaDaApuracao, { apuracao: apuracao(["Informar ou conferir o saldo anterior de ICMS."]), hrefConferencias: "/sped-fiscal/apuracao?vista=conferencias" }));
    expect(h).toContain("1 a resolver");
    expect(h).toContain("vista=conferencias");
  });
  it("a aba Conferências lista cada pendência; sem nenhuma, o aviso", () => {
    expect(renderToStaticMarkup(React.createElement(ConferenciasDaApuracao, { pendencias: ["Documento 12: dados fiscais incompletos."] }))).toContain("Documento 12: dados fiscais incompletos.");
    expect(renderToStaticMarkup(React.createElement(ConferenciasDaApuracao, { pendencias: [] }))).toContain("Nenhuma conferência a resolver");
  });
});
