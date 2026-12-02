import { describe, expect, it } from "vitest";
import { abasDoApoio, enderecoComABusca, enderecoDaAba } from "./abas";
import { ORDEM_PADRAO, type OrdemDoMenu } from "@/lib/menuDoSetor";

const todos = () => true;
const chaves = (l: { chave: string }[]) => l.map((a) => a.chave);

describe("as abas do Apoio (melhoria-949)", () => {
  it("na ordem padrão: Senhas, Fluxos, Manuais", () => {
    expect(chaves(abasDoApoio(todos))).toEqual(["senhas", "fluxos", "manuais"]);
  });

  it("só as de módulo ligado", () => {
    expect(chaves(abasDoApoio((m) => m !== "bpo_fluxos"))).toEqual(["senhas", "manuais"]);
    expect(abasDoApoio(() => false)).toEqual([]);
  });

  it("seguem a ordem e o olho do organizador do setor", () => {
    const ordem: OrdemDoMenu = { ...ORDEM_PADRAO, dentro: { apoio: ["manuais", "senhas"] }, ocultasDentro: { apoio: ["fluxos"] } };
    expect(chaves(abasDoApoio(todos, ordem))).toEqual(["manuais", "senhas"]);
  });

  it("a aba aberta fica, mesmo escondida pelo olho", () => {
    const ordem: OrdemDoMenu = { ...ORDEM_PADRAO, ocultasDentro: { apoio: ["fluxos"] } };
    expect(chaves(abasDoApoio(todos, ordem, "fluxos"))).toEqual(["senhas", "fluxos", "manuais"]);
  });

  it("a chave antiga do Cálculos na ordem gravada não atrapalha", () => {
    const ordem: OrdemDoMenu = { ...ORDEM_PADRAO, dentro: { apoio: ["calculos", "fluxos"] } };
    expect(chaves(abasDoApoio(todos, ordem))).toEqual(["fluxos", "senhas", "manuais"]);
  });

  it("o endereço leva o setor só quando há escolha", () => {
    expect(enderecoDaAba({ caminho: "/apoio/senhas" })).toBe("/apoio/senhas");
    expect(enderecoDaAba({ caminho: "/apoio/senhas" }, "dp")).toBe("/apoio/senhas?setor=dp");
  });

  it("o endereço antigo leva a mesma busca", () => {
    expect(enderecoComABusca("/apoio/fluxos", {})).toBe("/apoio/fluxos");
    expect(enderecoComABusca("/apoio/fluxos", { setor: "dp", fluxo: "abc", versao: undefined })).toBe("/apoio/fluxos?setor=dp&fluxo=abc");
    expect(enderecoComABusca("/apoio/senhas", { x: ["1", "2"] })).toBe("/apoio/senhas?x=1&x=2");
  });
});
