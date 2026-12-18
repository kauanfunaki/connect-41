import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { abaDoEsocial, enderecoDoEsocial, EVENTOS_DO_CATALOGO, nomeDoEvento, recorteDaFila, SITUACOES_DO_RECORTE } from "./catalogo";

// A tela do eSocial no padrão do DP (09/12/2026, MEL-1280, escolhas E1, E2, E4 e E5).

const fonte = (arquivo: string) => readFileSync(path.join(__dirname, arquivo), "utf8");

describe("nomes dos eventos (E5)", () => {
  it("põe o nome primeiro e o código depois", () => {
    expect(nomeDoEvento("S-2230")).toBe("Afastamento · S-2230");
    expect(nomeDoEvento("S-2220")).toBe("ASO · S-2220");
    expect(nomeDoEvento("S-2200")).toBe("Admissão · S-2200");
  });
  it("devolve o código quando não conhece o evento", () => {
    expect(nomeDoEvento("S-9999")).toBe("S-9999");
  });
});

describe("catálogo dos não periódicos da aba Gerar", () => {
  it("tem os onze não periódicos da escolha, cada um com janela", () => {
    const chaves = EVENTOS_DO_CATALOGO.map((e) => e.chave);
    for (const c of ["S-2206", "S-2230", "S-2298", "S-2399", "S-2220", "S-2240", "S-2210", "S-1070", "S-2190", "S-2231", "S-2500", "S-2501"]) expect(chaves).toContain(c);
    const janelas = fonte("janelas.tsx");
    for (const c of chaves) expect(janelas).toContain(`case "${c}":`);
  });
});

describe("fila (E1)", () => {
  it("lê o recorte e a aba da URL, com padrão", () => {
    expect(recorteDaFila("prontos")).toBe("prontos");
    expect(recorteDaFila("qualquer")).toBeNull();
    expect(recorteDaFila(undefined)).toBeNull();
    expect(abaDoEsocial("gerar")).toBe("gerar");
    expect(abaDoEsocial("x")).toBe("fila");
  });
  it("cada situação do evento cai em um recorte só", () => {
    const todas = Object.values(SITUACOES_DO_RECORTE).flat();
    expect(new Set(todas).size).toBe(todas.length);
  });
  it("monta o endereço trocando parâmetros e sem levar as janelas de um passo", () => {
    expect(enderecoDoEsocial({ empresa: "c1", tipo: "S-2230", converter: "e1", enviar: "1" }, { situacao: "prontos" })).toBe("/dp/esocial?empresa=c1&situacao=prontos&tipo=S-2230");
    expect(enderecoDoEsocial({ empresa: "c1", aba: "gerar", gerar: "S-2220" }, { gerar: null, aba: "fila" })).toBe("/dp/esocial?empresa=c1");
    // A página da fila segue na janela e volta à primeira quando o recorte muda (MEL-1480).
    expect(enderecoDoEsocial({ empresa: "c1", pagina: "3" }, { enviar: "1" })).toBe("/dp/esocial?empresa=c1&pagina=3&enviar=1");
    expect(enderecoDoEsocial({ empresa: "c1", pagina: "3" }, { situacao: "prontos" })).toBe("/dp/esocial?empresa=c1&situacao=prontos");
    expect(enderecoDoEsocial({ empresa: "c1", pagina: "3" }, { pagina: "4" })).toBe("/dp/esocial?empresa=c1&pagina=4");
  });
});

describe("contrato com a ficha da pessoa e o Painel do DP", () => {
  const pagina = fonte("page.tsx");
  it("abre a janela pedida em ?gerar= com a pessoa de ?pessoa=", () => {
    expect(pagina).toMatch(/params\.gerar/);
    expect(pagina).toMatch(/pessoa=\{params\.pessoa \?\? null\}/);
  });
  it("só abre janela de gerar e o envio para quem pode agir", () => {
    expect(pagina).toMatch(/const pedido = tela\.podeAgir && params\.gerar/);
    expect(pagina).toMatch(/\{tela\.podeAgir && \(\s*<EnvioAoEsocial/);
  });
  it("filtra a fila pelo tipo e pela pessoa no banco, página a página (MEL-1480)", () => {
    expect(pagina).toMatch(/filaDoEsocial\([^)]*tipo: params\.tipo \|\| null, personId: params\.pessoa \|\| null/);
    expect(pagina).toMatch(/<Pagination page=\{fila\.pagina\}/);
  });
});

describe("linha da fila (E4)", () => {
  const acoes = fonte("AcoesDoEvento.tsx");
  it("o recibo manual e o S-3000 ficam no ⋯, o S-3000 em vermelho e com confirmação", () => {
    expect(acoes).toMatch(/Registrar recibo manualmente/);
    expect(acoes).toMatch(/danger[\s\S]{0,200}Excluir no eSocial \(S-3000\)/);
    expect(acoes).toMatch(/<ConfirmDialog/);
  });
  it("sem campo dentro da célula nem <a> cru na fila", () => {
    const pagina = fonte("page.tsx");
    expect(pagina).not.toMatch(/<a\s/);
    expect(pagina).not.toMatch(/name="recibo"/);
  });
});
