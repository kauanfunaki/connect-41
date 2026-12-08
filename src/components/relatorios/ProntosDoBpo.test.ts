import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ListaDasParcelas, ListaDoFaturamento, QuadroDosPedidos } from "./ProntosDoBpo";
import { RelatoriosProntos } from "./AbasDosRelatorios";
import { montarFaturamento, ordenarParcelas, parcelasAFaturar, resumirPedidos, type NotaDoFaturamento } from "@/lib/relatorios/prontosDoBpo";
import { VISOES_PRONTAS } from "@/lib/relatorios/tabelaDinamica";

// Os cartões e as telas dos relatórios prontos do BPO (08/12/2026, MEL-1150).
// Dados inventados.

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const ETAPAS = new Map([
  ["20", "Venda efetivada"],
  ["50", "Em produção"],
]);
const parcelas = ordenarParcelas(
  parcelasAFaturar(
    [
      { id: "a", numero: "501", cliente: "Cliente Alfa", etapaCodigo: "20", inclusao: "2026-11-02", previsao: "2026-12-01", totalCentavos: 70000, parcelas: [{ vencimento: null, dias: 0, centavos: 70000 }] },
      {
        id: "b",
        numero: "502",
        cliente: "Cliente Beta",
        etapaCodigo: "50",
        inclusao: null,
        previsao: "2027-01-10",
        totalCentavos: 30000,
        parcelas: [
          { vencimento: null, dias: 0, centavos: 10000 },
          { vencimento: null, dias: 30, centavos: 20000 },
        ],
      },
    ],
    ETAPAS,
    "2026-12-08"
  )
);

describe("aba Prontos", () => {
  const doBpo = [
    { id: "pedidos-a-faturar", rotulo: "Pedidos a faturar", descricao: "Os pedidos em aberto.", href: "/tabela-dinamica/pedidos-a-faturar?empresa=emp-1" },
    { id: "faturamento-do-mes", rotulo: "Faturamento do mês", descricao: "As notas do mês.", href: "/tabela-dinamica/faturamento-do-mes?empresa=emp-1" },
  ];

  it("os modelos do BPO numa seção própria, antes das visões da tabela dinâmica", () => {
    const h = html(React.createElement(RelatoriosProntos, { doBpo, visoes: VISOES_PRONTAS, hrefDaVisao: (v) => `/tabela-dinamica?visao=${v.id}` }));
    expect(h.indexOf("Vendas e faturamento")).toBeGreaterThan(-1);
    expect(h.indexOf("Vendas e faturamento")).toBeLessThan(h.indexOf("Contas e caixa"));
    expect(h).toContain('href="/tabela-dinamica/pedidos-a-faturar?empresa=emp-1"');
    expect(h).toContain('href="/tabela-dinamica/faturamento-do-mes?empresa=emp-1"');
    expect(h).toContain('<h2 class="mb-2 text-section font-semibold text-fg">');
    // O cartão inteiro é o link, como os outros cartões da aba.
    expect(h).toContain("after:absolute after:inset-0");
  });

  it("sem os do BPO, a grade de sempre, sem os títulos de seção", () => {
    const h = html(React.createElement(RelatoriosProntos, { visoes: VISOES_PRONTAS, hrefDaVisao: (v) => `/tabela-dinamica?visao=${v.id}` }));
    expect(h).not.toContain("Vendas e faturamento");
    expect(h).toContain("Despesas por categoria");
  });
});

describe("Pedidos a faturar", () => {
  it("o quadro etapa × mês com o total a faturar no rodapé", () => {
    const h = html(React.createElement(QuadroDosPedidos, { resumo: resumirPedidos(parcelas) }));
    expect(h).toContain("Por etapa e mês da previsão");
    expect(h).toContain("c41-tabela");
    for (const t of ["Dez/26", "Jan/27", "Venda efetivada", "Em produção", "<tfoot>", "Total a faturar"]) expect(h).toContain(t);
    expect(h).toMatch(/R\$\s1\.000,00/);
    // O mês sem valor é traço, não "R$ 0,00".
    expect(h).not.toMatch(/R\$\s0,00/);
  });

  it("as parcelas: selo da situação, o número da parcela quando há mais de uma, datas e o total na barra", () => {
    const h = html(React.createElement(ListaDasParcelas, { parcelas, total: 100000, vazio: { titulo: "Nada", descricao: "Nada aqui." } }));
    expect(h).toContain("3 parcelas");
    expect(h).toContain("Faturamento atrasado");
    expect(h).toContain("Aguardando faturamento");
    expect(h).toContain("502<span class=\"text-fg-muted\"> · 1/2</span>");
    expect(h).not.toContain("501<span");
    expect(h).toContain("02/11/2026");
    expect(h).toContain("09/02/2027");
    expect(h).toContain("w-px whitespace-nowrap");
    expect(h).not.toContain("px-3");
  });

  it("sem parcela, o vazio dentro do casco", () => {
    const h = html(React.createElement(ListaDasParcelas, { parcelas: [], total: 0, vazio: { titulo: "Nada neste recorte", descricao: "Mude a etapa." } }));
    expect(h).toContain("Nada neste recorte");
    expect(h).toContain("c41-casco");
    expect(h).not.toContain("<table");
  });
});

describe("Faturamento do mês", () => {
  const nota = (n: Partial<NotaDoFaturamento> & { id: string }): NotaDoFaturamento => ({
    tipo: "NFE",
    numero: "100",
    serie: "1",
    emissao: "2026-11-10",
    cliente: "Cliente Alfa",
    cfops: "6101",
    situacao: "AUTORIZADA",
    centavos: 100000,
    ...n,
  });

  it("a entrada com o selo e o valor negativo em vermelho; o CFOP com ponto; o total na barra", () => {
    const f = montarFaturamento([nota({ id: "n1" }), nota({ id: "d1", numero: "7", emissao: "2026-11-20", cfops: "2949", centavos: 40000 })]);
    const h = html(React.createElement(ListaDoFaturamento, { faturamento: f }));
    expect(h).toContain("2 notas");
    expect(h).toContain("6.101");
    expect(h).toContain("2.949");
    expect(h).toContain("Entrada");
    expect(h).toContain("text-danger");
    expect(h).toMatch(/R\$\s600,00/);
  });

  it("sem nota autorizada, o vazio", () => {
    const h = html(React.createElement(ListaDoFaturamento, { faturamento: montarFaturamento([nota({ id: "c", situacao: "CANCELADA" })]) }));
    expect(h).toContain("Nenhuma nota autorizada neste período");
    expect(h).not.toContain("<table");
  });
});
