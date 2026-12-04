import { describe, expect, it } from "vitest";
import { descricaoDoRetorno, idCurtoDoEndereco, lerEnderecoDoRetorno, lerTipoDeRetorno, tituloDoRetorno } from "./retorno";

// O que se testa: o que o item do Controle interno leva quando alguém conta o
// que achou de uma tela em teste (04/12/2026, FUN-1038) — título curto com a
// tela, descrição com o texto e de onde veio — e o que o formulário aceita.

describe("tituloDoRetorno", () => {
  it("marca a tela e leva o começo do texto, numa linha", () => {
    expect(tituloDoRetorno({ tela: "Conciliação bancária", texto: "O saldo ficou\n acima do extrato" })).toBe(
      "Em teste · Conciliação bancária: O saldo ficou acima do extrato",
    );
  });

  it("texto longo é cortado na palavra, com reticências, e o título cabe em 200", () => {
    const titulo = tituloDoRetorno({ tela: "Conciliação bancária", texto: "palavra ".repeat(60) });
    expect(titulo.endsWith("palavra…")).toBe(true);
    expect(titulo.length).toBeLessThanOrEqual(200);
    const comNomeLongo = tituloDoRetorno({ tela: "T".repeat(180), texto: "x".repeat(300) });
    expect(comNomeLongo.length).toBeLessThanOrEqual(200);
  });
});

describe("descricaoDoRetorno", () => {
  it("o texto inteiro, a tela, o endereço, quem mandou e quando (São Paulo)", () => {
    const descricao = descricaoDoRetorno({
      tipo: "problema",
      texto: "  O botão Conciliar some na segunda página.  ",
      tela: "Conciliação bancária",
      endereco: "/conciliacao?pagina=2",
      quem: { nome: "Paula", setores: ["BPO", "Financeiro"] },
      quando: new Date("2026-12-04T18:30:00Z"),
      aviso: "Conciliação nova,\n por regra.",
    });
    expect(descricao.split("\n")).toEqual([
      "O botão Conciliar some na segunda página.",
      "",
      "---",
      "Retorno de tela em teste: Algo deu errado.",
      "Tela: Conciliação bancária",
      "Endereço: /conciliacao?pagina=2",
      "Quem mandou: Paula (BPO, Financeiro)",
      "Quando: 04/12/2026, 15:30",
      "Aviso da faixa: Conciliação nova, por regra.",
    ]);
  });

  it("sugestão, sem setor e sem aviso", () => {
    const descricao = descricaoDoRetorno({
      tipo: "sugestao", texto: "Mostrar a regra", tela: "X", endereco: "/x", quem: { nome: "Ana", setores: [] }, quando: new Date(), aviso: null,
    });
    expect(descricao).toContain("Retorno de tela em teste: Tenho uma sugestão.");
    expect(descricao).toContain("Quem mandou: Ana (sem setor)");
    expect(descricao).not.toContain("Aviso da faixa");
  });
});

describe("entradas do formulário", () => {
  it("o tipo: só as duas escolhas", () => {
    expect(lerTipoDeRetorno("problema")).toBe("problema");
    expect(lerTipoDeRetorno("sugestao")).toBe("sugestao");
    expect(lerTipoDeRetorno("BUG")).toBeNull();
  });

  it("o endereço: caminho do próprio Connect, sem quebra de linha", () => {
    expect(lerEnderecoDoRetorno("/pagar/abc?filtro=1#x")).toEqual({ caminho: "/pagar/abc", endereco: "/pagar/abc?filtro=1#x" });
    expect(lerEnderecoDoRetorno("//outro.site/pagar")).toBeNull();
    expect(lerEnderecoDoRetorno("https://outro.site")).toBeNull();
    expect(lerEnderecoDoRetorno("/pagar\nTela: falsa")).toBeNull();
    expect(lerEnderecoDoRetorno("/" + "a".repeat(600))).toBeNull();
  });

  it("o id curto pelo endereço do item", () => {
    expect(idCurtoDoEndereco("/controle-interno/bug-123")).toBe("BUG-123");
  });
});
