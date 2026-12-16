import { describe, expect, it } from "vitest";
import { buscarArtigos } from "./busca";
import { casaComABusca } from "./texto";

// BUG-1401: a busca da central comparava a frase inteira com o nome da tela.

const todos = () => true;

describe("os cartões da central", () => {
  it("acha por palavra, e não pela frase inteira", () => {
    expect(casaComABusca("hora extra", ["Horas extras", "Lançar e aprovar"])).toBe(true);
    expect(casaComABusca("extrato conciliar", ["Conciliação bancária", "O extrato contra as contas"])).toBe(true);
    expect(casaComABusca("férias", ["Programação de FERIAS"])).toBe(true);
  });
  it("todas as palavras têm de aparecer, no começo de alguma", () => {
    expect(casaComABusca("hora extra", ["Convenções coletivas", "hora de entrada"])).toBe(false);
    expect(casaComABusca("feriado", ["Férias"])).toBe(false);
    expect(casaComABusca("vaga", ["Divagação"])).toBe(true); // o pedaço de texto ainda vale, como antes
  });
  it("sem nada digitado, mostra tudo", () => {
    expect(casaComABusca("  ", ["qualquer"])).toBe(true);
  });
});

describe("os artigos na busca da central", () => {
  // As buscas da auditoria de 15/12 que não achavam nada, com o artigo certo entre os quatro primeiros.
  it.each([
    ["S-2399", "dp2_esocial"],
    ["afastamento", "dp2_esocial"],
    ["rescisão", "dp2_rescisoes"],
    ["admissão", "dp2_esocial"],
    ["holerite", "dp2_competencia"],
    ["boleto", "bpo_contas_receber"],
    ["centro de custo", "bpo_cadastros"],
    ["importar XML", "fiscal_documentos"],
    ["certidão negativa", "societario_certidoes"],
    ["banco de talentos", "recrutamento_candidatos"],
    ["reunião", "geral:agenda"],
    ["token", "geral:tokens-de-acesso"],
    ["feriado", "geral:empresas"],
    ["convidar cliente", "geral:empresas"],
    ["hora extra", "dp_horas_extras"],
    ["décimo terceiro", "dp2_decimo"],
    ["abrir empresa", "societario_processos"],
    ["exigência da Junta", "societario_prazos"],
  ])("“%s” acha %s", (termo, chave) => {
    expect(buscarArtigos(termo, todos).slice(0, 4).map((a) => a.chave)).toContain(chave);
  });

  it("um resultado por artigo, com o endereço da seção; o evento do eSocial abre a janela", () => {
    const r = buscarArtigos("transferência", todos);
    expect(new Set(r.map((a) => a.chave)).size).toBe(r.length);
    expect(r[0]!.href).toMatch(/^\/ajuda\/geral%3Atransferencias#secao-\d+$/);
    expect(buscarArtigos("2399", todos)[0]!.href).toBe("/dp/esocial?gerar=S-2399");
  });

  it("só o que a pessoa lê", () => {
    expect(buscarArtigos("rescisão", (_m, chave) => !chave.startsWith("dp2_")).some((a) => a.chave.startsWith("dp2_"))).toBe(false);
    expect(buscarArtigos("onde como", todos)).toEqual([]);
  });
});
