import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { EstruturaDoProduto, OrdemDeProducao } from "@/lib/integracoes/omie/producao";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/producao",
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));
vi.mock("@/app/(app)/producao/actions", () => ({ lerProducaoDeNovo: vi.fn() }));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { faltaComprar, ordensNaTela, resumoDaProducao } = await import("@/lib/integracoes/omie/producao");
const { ResumoDaProducao, alertasDaProducao } = await import("./ResumoDaProducao");
const { AbaDasOrdens } = await import("./AbaDasOrdens");
const { AbaDasEstruturas } = await import("./AbaDasEstruturas");
const { AbaFaltaComprar } = await import("./AbaFaltaComprar");
const { ReceitaDoProduto } = await import("./ReceitaDoProduto");
const { SelosDaOrdem } = await import("./SelosDaOrdem");
const { hrefDaProducao, lerAba } = await import("./formato");
const { AtualizarProducaoDoOmie } = await import("../AtualizarProducaoDoOmie");

// As telas da Produção (08/12/2026, FUN-1227), com dados fictícios.

const ordem = (extra: Partial<OrdemDeProducao>): OrdemDeProducao => ({
  id: "1",
  numero: "2026/00001",
  produtoId: "A",
  quantidade: 10,
  etapaDoOmie: "10",
  concluida: false,
  previsao: "2026-12-20",
  inicio: null,
  concluidaEm: null,
  incluidaEm: null,
  local: null,
  reservada: false,
  observacao: null,
  ...extra,
});

const banqueta: EstruturaDoProduto = {
  produtoId: "A",
  codigo: "PA-001",
  descricao: "Banqueta de madeira",
  unidade: "UN",
  familia: "Móveis",
  itens: [
    { id: "1", componenteId: "M1", codigo: "MP-010", descricao: "Tábua de pinus", unidade: "UN", quantidade: 2, perda: 10 },
    { id: "2", componenteId: "M2", codigo: "MP-011", descricao: "Parafuso 4x40", unidade: "UN", quantidade: 8, perda: null },
  ],
};

const brutas = [
  ordem({ id: "1", numero: "2026/00001", previsao: "2026-12-01" }),
  ordem({ id: "2", numero: "2026/00002", etapaDoOmie: "20", quantidade: 5 }),
  ordem({ id: "3", numero: "2026/00003", etapaDoOmie: "60", concluida: true, concluidaEm: "2026-12-05" }),
  ordem({ id: "4", numero: "2026/00004", produtoId: "Z" }),
];
const nomes = new Map([["A", { codigo: "PA-001", descricao: "Banqueta de madeira", unidade: "UN" }]]);
const ordens = ordensNaTela(brutas, nomes, new Set(["A"]), "2026-12-08");
const saldos = new Map<string, number | null>([["M1", 10]]);
const materias = faltaComprar(brutas, [banqueta], saldos);
const resumo = resumoDaProducao(ordens, 1, materias);
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const params = { empresa: "e1" };

describe("endereços da Produção", () => {
  it("a aba padrão e a página 1 não vão na URL", () => {
    expect(hrefDaProducao({ empresa: "e1", aba: "ordens", pagina: "1" })).toBe("/producao?empresa=e1");
    expect(hrefDaProducao({ empresa: "e1" }, { aba: "falta", situacao: "falta" })).toBe("/producao?empresa=e1&aba=falta&situacao=falta");
    expect(hrefDaProducao({ empresa: "e1", produto: "A" }, { produto: null })).toBe("/producao?empresa=e1");
    expect(lerAba("estruturas")).toBe("estruturas");
    expect(lerAba("outra")).toBe("ordens");
  });
});

describe("ResumoDaProducao", () => {
  const naTela = { aba: "ordens" as const, etapa: "", prazo: "", situacao: "" };

  it("os cartões das etapas e o Falta comprar, com o atalho para o recorte", () => {
    const h = html(React.createElement(ResumoDaProducao, { resumo, params, naTela }));
    expect(h).toContain("Abertas");
    expect(h).toContain("Em produção");
    expect(h).toContain("Concluídas");
    expect(h).toContain("últimos 90 dias");
    expect(h).toContain("Falta comprar");
    expect(h).toContain("de 2 matérias-primas");
    expect(h).toContain('href="/producao?empresa=e1&amp;etapa=aberta"');
    expect(h).toContain('href="/producao?empresa=e1&amp;aba=falta&amp;situacao=falta"');
  });

  it("o cartão ligado volta a todas no clique", () => {
    const h = html(React.createElement(ResumoDaProducao, { resumo, params, naTela: { ...naTela, etapa: "aberta" } }));
    expect(h).toContain("mostrando só estas · clique para ver todas");
    expect(h).toContain('aria-current="true"');
  });

  it("'Pedem atenção': atrasadas, matéria-prima faltando e ordens sem estrutura", () => {
    const alertas = alertasDaProducao(resumo, params, naTela);
    expect(alertas.map((a) => a.frase)).toEqual(["1 ordem atrasada", "1 matéria-prima faltando", "1 ordem sem estrutura", "1 matéria-prima fora do estoque lido"]);
    expect(alertas[0].href).toBe("/producao?empresa=e1&prazo=atrasada");
    const h = html(React.createElement(ResumoDaProducao, { resumo, params, naTela }));
    expect(h).toContain("Pedem atenção");
    expect(h).toContain("c41-rotulo");
  });
});

describe("AbaDasOrdens", () => {
  const props = { ordens, params, busca: "", pedida: 1, recorte: { etapa: "" as const, prazo: "" as const } };

  it("a tabela no casco, na ordem do quadro, com a etapa em selo e a atrasada marcada", () => {
    const h = html(React.createElement(AbaDasOrdens, props));
    expect(h).toContain("c41-tabela");
    expect(h).toContain("4 ordens");
    expect(h.indexOf("2026/00001")).toBeLessThan(h.indexOf("2026/00002"));
    expect(h.indexOf("2026/00002")).toBeLessThan(h.indexOf("2026/00003"));
    expect(h).toContain("Em produção");
    expect(h).toContain("Concluída");
    expect(h).toContain("Atrasada");
    expect(h).toContain("text-warning-fg");
    expect(h).toContain("10 UN");
    expect(h).toContain("fora do cadastro lido");
  });

  it("recorte sem nada: 'Nada encontrado'; sem ordem nenhuma, o vazio da leitura", () => {
    expect(html(React.createElement(AbaDasOrdens, { ...props, busca: "inexistente" }))).toContain("Nada encontrado");
    expect(html(React.createElement(AbaDasOrdens, { ...props, ordens: [] }))).toContain("Nenhuma ordem de produção no Omie");
  });

  it("a etapa do Omie vai na dica do selo", () => {
    const h = html(React.createElement(SelosDaOrdem, { etapa: "em-producao", etapaDoOmie: "20", atrasada: false }));
    expect(h).toContain('data-dica="Etapa 20 no Omie"');
    expect(h).not.toContain("Atrasada");
  });
});

describe("AbaDasEstruturas e a gaveta da receita", () => {
  it("cada produto com quantas matérias-primas e ordens em aberto; a linha abre a gaveta", () => {
    const h = html(React.createElement(AbaDasEstruturas, { estruturas: [banqueta], ordensEmAberto: new Map([["A", 2]]), params, busca: "", pedida: 1 }));
    expect(h).toContain("c41-tabela");
    expect(h).toContain("1 produto com estrutura");
    expect(h).toContain("Banqueta de madeira");
    expect(h).toContain('href="/producao?empresa=e1&amp;produto=A"');
    expect(html(React.createElement(AbaDasEstruturas, { estruturas: [], ordensEmAberto: new Map(), params, busca: "", pedida: 1 }))).toContain("Nenhuma estrutura de produto no Omie");
  });

  it("a receita: quantidade, perda, consumo e saldo", () => {
    const h = html(React.createElement(ReceitaDoProduto, { estrutura: banqueta, saldos, ordensEmAberto: 2 }));
    expect(h).toContain("Tábua de pinus");
    expect(h).toContain("perda 10 %");
    expect(h).toContain("consome 2,2");
    expect(h).toContain("saldo 10");
    expect(h).toContain("fora do estoque lido");
    expect(h).toContain("2 ordens em aberto");
    expect(h).toContain("uppercase");
  });
});

describe("AbaFaltaComprar", () => {
  it("a que falta primeiro, com o selo e a coluna Falta", () => {
    const h = html(React.createElement(AbaFaltaComprar, { materias, params, busca: "", pedida: 1, filtro: "" }));
    expect(h).toContain("c41-tabela");
    expect(h).toContain("2 matérias-primas");
    // Tábua: (10 + 5) × 2 × 1,1 = 33 contra 10 → faltam 23.
    expect(h).toContain("33 UN");
    expect(h).toContain(">23<");
    expect(h).toContain("Fora do estoque lido");
    expect(h.indexOf("Tábua de pinus")).toBeLessThan(h.indexOf("Parafuso 4x40"));
  });

  it("filtro sem nada e lista vazia", () => {
    expect(html(React.createElement(AbaFaltaComprar, { materias, params, busca: "", pedida: 1, filtro: "coberta" }))).toContain("Nada encontrado");
    expect(html(React.createElement(AbaFaltaComprar, { materias: [], params, busca: "", pedida: 1, filtro: "" }))).toContain("Nenhuma matéria-prima pedida");
  });
});

describe("AtualizarProducaoDoOmie", () => {
  it("o mesmo 'Atualizado há X' do estoque, com a dica da produção", () => {
    const agora = new Date("2026-12-08T13:42:00.000Z").getTime();
    const lida = new Date("2026-12-08T06:12:00.000Z").getTime();
    const h = html(
      React.createElement(AtualizarProducaoDoOmie, {
        companyId: "e1",
        leitura: { lendo: false, comecouEm: lida, lidaEm: lida, terminouEm: lida + 60_000, falhou: false, gatilho: "madrugada" },
        agoraDoServidor: agora,
      })
    );
    expect(h).toContain("Atualizado há 7 h");
    expect(h).toContain("Atualizar do Omie");
    expect(h).toContain("atualiza a produção sozinho");
  });
});
