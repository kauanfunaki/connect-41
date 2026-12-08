import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LinhaDoEspelho } from "@/lib/integracoes/omie/estoque";
import type { EspelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/estoque-do-omie",
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));
// O extrato lê o Omie na hora: fora do teste.
vi.mock("./Extrato", () => ({ EsqueletoDoExtrato: () => null, TabelaDoExtrato: () => null, UltimosMovimentos: () => null }));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { resumoDoEstoque, juntarPorProduto } = await import("@/lib/integracoes/omie/estoque");
const { ResumoDoEstoque, alertasDoResumo } = await import("./ResumoDoEstoque");
const { SelosDaSituacao } = await import("./SelosDaSituacao");
const { AbaDaPosicao } = await import("./AbaDaPosicao");
const { AbaDosMovimentos } = await import("./AbaDosMovimentos");
const { AbaDosLocais } = await import("./AbaDosLocais");

const linha = (extra: Partial<LinhaDoEspelho>): LinhaDoEspelho => ({
  id: "1",
  codigo: "P-1",
  descricao: "Produto",
  saldo: 10,
  reservado: null,
  fisico: null,
  cmc: 2,
  estoqueMinimo: 5,
  pendente: 0,
  local: "A",
  unidade: "UN",
  familia: null,
  ...extra,
});

const espelho: EspelhoDaEmpresa = {
  leitura: null,
  locais: [
    { id: "A", codigo: "DEP", descricao: "Depósito principal", tipo: null, padrao: true, inativo: false },
    { id: "B", codigo: "LOJ", descricao: "Loja", tipo: null, padrao: false, inativo: false },
  ],
  linhas: [
    linha({ id: "1", descricao: "Cabo flexível", saldo: 8, estoqueMinimo: 20, local: "A" }),
    linha({ id: "2", descricao: "Fita isolante", saldo: -4, estoqueMinimo: null, local: "A" }),
    linha({ id: "3", descricao: "Disjuntor", saldo: 140, estoqueMinimo: 50, local: "A", cmc: 3 }),
    linha({ id: "4", descricao: "Tomada", saldo: 3, estoqueMinimo: null, pendente: 9, local: "B" }),
  ],
};
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const params = { empresa: "e1" };

// O resumo acima das abas (08/12/2026, BUG-1200, escolha E1 = A).
describe("ResumoDoEstoque", () => {
  const resumo = resumoDoEstoque(juntarPorProduto(espelho.linhas));

  it("os quatro cartões: valor, com saldo de quantos, e os dois alertas com o atalho para o filtro", () => {
    const h = html(React.createElement(ResumoDoEstoque, { resumo, params, situacaoNaTela: null }));
    expect(h).toContain("Valor em estoque");
    expect(h).toContain("3 de 4");
    expect(h).toContain("0 zerados");
    expect(h).toContain("Abaixo do mínimo");
    expect(h).toContain("Saldo negativo");
    expect(h).toContain("Ver o 1 ›");
    expect(h).toContain('href="/estoque-do-omie?empresa=e1&amp;situacao=abaixo-do-minimo"');
    expect(h).toContain('href="/estoque-do-omie?empresa=e1&amp;situacao=negativo"');
  });

  it("a faixa Pedem atenção traz o pedido maior que o saldo, que não tem cartão", () => {
    const h = html(React.createElement(ResumoDoEstoque, { resumo, params, situacaoNaTela: null }));
    expect(h).toContain("Pedem atenção");
    expect(h).toContain("1 com pedido maior que o saldo ›");
    expect(h).toContain('href="/estoque-do-omie?empresa=e1&amp;situacao=pedido-maior"');
    expect(alertasDoResumo(resumo).map((a) => a.situacao)).toEqual(["abaixo-do-minimo", "negativo", "pedido-maior"]);
  });

  it("o alerta que a Posição mostra fica marcado, e o cartão dele volta a todos", () => {
    const h = html(React.createElement(ResumoDoEstoque, { resumo, params, situacaoNaTela: "negativo" }));
    expect(h.match(/aria-current="(true|page)"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(h).toContain("mostrando só estes · clique para ver todos");
    expect(h).toContain('href="/estoque-do-omie?empresa=e1"');
  });

  it("sem alerta, sem a faixa e sem o atalho", () => {
    const tranquilo = resumoDoEstoque(juntarPorProduto([linha({ saldo: 50 })]));
    const h = html(React.createElement(ResumoDoEstoque, { resumo: tranquilo, params, situacaoNaTela: null }));
    expect(h).not.toContain("Pedem atenção");
    expect(h).not.toContain("Ver os");
  });
});

describe("SelosDaSituacao", () => {
  it("negativo em vermelho, abaixo do mínimo em âmbar e Ok só onde a coluna pede", () => {
    expect(html(React.createElement(SelosDaSituacao, { p: { saldo: -4, estoqueMinimo: 20, pendente: 0 } }))).toMatch(/text-danger-fg[^>]*>Negativo</);
    expect(html(React.createElement(SelosDaSituacao, { p: { saldo: 8, estoqueMinimo: 20, pendente: 0 } }))).toMatch(/text-warning-fg[^>]*>Abaixo do mínimo</);
    expect(html(React.createElement(SelosDaSituacao, { p: { saldo: 80, estoqueMinimo: 20, pendente: 0 } }))).toBe("");
    expect(html(React.createElement(SelosDaSituacao, { p: { saldo: 80, estoqueMinimo: 20, pendente: 0 }, comOk: true }))).toMatch(/text-success-fg[^>]*>Ok</);
  });

  it("o pedido maior que o saldo é um segundo selo, com o pedido na dica, e tira o Ok", () => {
    const h = html(React.createElement(SelosDaSituacao, { p: { saldo: 3, estoqueMinimo: null, pendente: 9 }, comOk: true }));
    expect(h).toContain("Pedido maior que o saldo");
    expect(h).toContain('data-dica="Em pedido de venda: 9; saldo: 3"');
    expect(h).not.toContain(">Ok<");
  });
});

describe("AbaDaPosicao", () => {
  const posicao = (recorte = { situacao: "" as const, saldo: "" as const }) =>
    html(React.createElement(AbaDaPosicao, { espelho, params, busca: "", pedida: 1, local: null, recorte }));

  it("a coluna Situação, sem os totais (que subiram para o resumo)", () => {
    const h = posicao();
    expect(h).toContain(">Situação</th>");
    expect(h).not.toContain("Produtos</p>");
    expect(h).toMatch(/text-success-fg[^>]*>Ok</);
    expect(h).toMatch(/text-danger[^"]*">−?-?4</);
  });

  it("o recorte filtra a tabela", () => {
    const h = posicao({ situacao: "negativo" as never, saldo: "" as const });
    expect(h).toContain("Fita isolante");
    expect(h).not.toContain("Disjuntor");
  });
});

describe("AbaDosMovimentos", () => {
  it("começa pela busca do produto, com os que pedem atenção como atalho", () => {
    const h = html(React.createElement(AbaDosMovimentos, { espelho, params, consulta: null, busca: "", pedida: 1 }));
    expect(h.indexOf("Qual produto?")).toBeGreaterThan(-1);
    expect(h.indexOf("Qual produto?")).toBeLessThan(h.indexOf("Ou comece pelos que pedem atenção"));
    const atalhos = h.slice(h.indexOf("Ou comece pelos que pedem atenção"));
    // O mais grave primeiro: negativo, abaixo do mínimo, pedido maior que o saldo.
    expect(atalhos.indexOf("Fita isolante")).toBeLessThan(atalhos.indexOf("Cabo flexível"));
    expect(atalhos.indexOf("Cabo flexível")).toBeLessThan(atalhos.indexOf("Tomada"));
  });

  it("buscando, os atalhos saem", () => {
    const h = html(React.createElement(AbaDosMovimentos, { espelho, params, consulta: null, busca: "cabo", pedida: 1 }));
    expect(h).not.toContain("Ou comece pelos que pedem atenção");
  });
});

describe("AbaDosLocais", () => {
  it("cada local mostra a parte do valor numa barra", () => {
    const h = html(React.createElement(AbaDosLocais, { espelho, params }));
    expect(h).toContain(">Parte do valor</th>");
    expect(h).toContain('role="progressbar"');
    // Depósito: 8×2 + 140×3 = 436; Loja: 3×2 = 6; total 442.
    expect(h).toContain('aria-valuetext="99% do valor em estoque"');
    expect(h).toContain('aria-valuetext="1% do valor em estoque"');
  });
});
