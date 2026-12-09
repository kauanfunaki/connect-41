import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ListaDasNotasEmitidas, ListaDosProdutos, QuadroDosClientes } from "./NotasEEstoqueDoBpo";
import { RelatoriosProntos } from "./AbasDosRelatorios";
import { linhasDasNotasEmitidas, resumirNotasEmitidas, type NotaEmitida } from "@/lib/relatorios/notasEmitidas";
import { produtosDoRelatorio } from "@/lib/relatorios/produtosEEstoque";
import { VISOES_PRONTAS } from "@/lib/relatorios/tabelaDinamica";

// As telas dos relatórios prontos de 09/12/2026 (MEL-1291). Dados inventados.

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const nota = (n: Partial<NotaEmitida> & { id: string }): NotaEmitida => ({
  tipo: "NFE",
  numero: "1",
  serie: null,
  emissao: "2026-11-10",
  cliente: "Cliente Alfa (simulado)",
  clienteDocumento: "11222333000181",
  cfops: "5101",
  situacao: "AUTORIZADA",
  centavos: 100000,
  origem: "omie",
  ...n,
});
const linhas = linhasDasNotasEmitidas([nota({ id: "a" }), nota({ id: "b", numero: "2", situacao: "CANCELADA", centavos: 5000, cliente: "Cliente Beta (simulado)", clienteDocumento: null })]);

describe("aba Prontos", () => {
  it("a seção Estoque depois de Compras", () => {
    const doBpo = [
      { id: "notas-de-compra", rotulo: "Notas de compra", descricao: "As notas.", href: "/c", secao: "compras" as const },
      { id: "produtos-e-estoque", rotulo: "Produtos e estoque", descricao: "O estoque.", href: "/e", secao: "estoque" as const },
    ];
    const h = html(React.createElement(RelatoriosProntos, { doBpo, visoes: VISOES_PRONTAS, hrefDaVisao: (v) => `/x?visao=${v.id}` }));
    expect(h.indexOf(">Compras<")).toBeLessThan(h.indexOf(">Estoque<"));
    expect(h.indexOf(">Estoque<")).toBeLessThan(h.indexOf("Contas e caixa"));
  });
});

describe("Faturamento das notas emitidas", () => {
  it("o quadro só com as autorizadas e o cliente que recorta a lista", () => {
    const h = html(React.createElement(QuadroDosClientes, { resumo: resumirNotasEmitidas(linhas), limite: 20, hrefDoCliente: (c) => `/x?cliente=${c}` }));
    expect(h).toContain("Por cliente e mês da emissão");
    expect(h).toContain('href="/x?cliente=11222333000181"');
    expect(h).not.toContain("Cliente Beta");
    expect(h).toContain("<tfoot>");
  });

  it("a lista com a situação em selo e a cancelada riscada", () => {
    const h = html(React.createElement(ListaDasNotasEmitidas, { linhas, total: 100000, pagina: 1, porPagina: 100, hrefDaPagina: () => "/x", vazio: { titulo: "Nada", descricao: "Nada." } }));
    expect(h).toContain("2 notas");
    expect(h).toContain("Autorizada");
    expect(h).toContain("Cancelada");
    expect(h).toContain("line-through");
    expect(h).toContain("11.222.333/0001-81");
    expect(h).toContain("Lida do Omie");
  });
});

describe("Produtos e estoque", () => {
  it("o selo só no que pede atenção", () => {
    const produtos = produtosDoRelatorio(
      [
        { id: "1", codigo: "A", descricao: "Produto A", saldo: 1, reservado: null, fisico: null, cmc: 2, estoqueMinimo: 5, pendente: null, local: "10", unidade: "UN", familia: null },
        { id: "2", codigo: "B", descricao: "Produto B", saldo: 9, reservado: null, fisico: null, cmc: 2, estoqueMinimo: 5, pendente: null, local: "10", unidade: "UN", familia: null },
      ],
      [],
      null
    );
    const h = html(React.createElement(ListaDosProdutos, { produtos, total: 2000, pagina: 1, porPagina: 100, hrefDaPagina: () => "/x", vazio: { titulo: "Nada", descricao: "Nada." } }));
    expect(h).toContain("2 produtos");
    expect(h).toContain("Abaixo do mínimo");
    expect(h).toContain("Em dia");
    expect(h).toContain("c41-casco");
  });
});
