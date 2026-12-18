import { describe, expect, it } from "vitest";
import { CAMINHO_DO_CONTABIL, telasDoContabil, telasDoContabilNaBusca } from "./menu";

const leitor = (q: string) => new URLSearchParams(q);

// O menu B do MIG-1085 (18/12/2026): o grupo "Lançamentos Domínio" com os sete
// passos, e o SPED Contribuições solto.
describe("menu do Contábil", () => {
  it("lista os sete passos na ordem do SPED Generator e o SPED Contribuições", () => {
    const { passos, contribuicoes } = telasDoContabil("/inicio", leitor(""));
    expect(passos.map((p) => p.label)).toEqual(["O que sobe e o que não sobe", "Pendências", "De-para contábil", "Relatório de lançamentos", "Pagamentos sem nota", "Saídas", "Geração em lote"]);
    expect(contribuicoes.label).toBe("SPED Contribuições");
    expect(passos.every((p) => !p.ativa) && !contribuicoes.ativa).toBe(true);
  });

  it("cada passo tem endereço próprio e leva a empresa e o mês escolhidos", () => {
    const { passos } = telasDoContabil(CAMINHO_DO_CONTABIL, leitor("empresa=e1&mes=2026-11&secao=regras"));
    expect(new Set(passos.map((p) => p.href)).size).toBe(7);
    expect(passos[2].href).toBe("/sped-contabil?aba=lancamentos&secao=regras&empresa=e1&mes=2026-11");
  });

  it("acende o passo da seção aberta, inclusive numa aba de dentro", () => {
    const acesas = (q: string) => telasDoContabil(CAMINHO_DO_CONTABIL, leitor(q)).passos.filter((p) => p.ativa).map((p) => p.chave);
    expect(acesas("secao=configuracao")).toEqual(["depara"]);
    expect(acesas("secao=historicos")).toEqual(["depara"]);
    expect(acesas("secao=dominio")).toEqual(["entradas"]);
    expect(acesas("")).toEqual(["entradas"]);
    expect(acesas("aba=contribuicoes&secao=gerar")).toEqual([]);
  });

  it("acende o SPED Contribuições na aba dele", () => {
    expect(telasDoContabil(CAMINHO_DO_CONTABIL, leitor("aba=contribuicoes&secao=gerar")).contribuicoes.ativa).toBe(true);
  });

  it("entra na busca com o nome de cada passo", () => {
    const busca = telasDoContabilNaBusca("Contábil");
    expect(busca).toHaveLength(8);
    expect(busca.map((t) => t.label)).toContain("Geração em lote");
    expect(busca.every((t) => t.code === "contabil_sped" && t.setor === "Contábil")).toBe(true);
  });
});
