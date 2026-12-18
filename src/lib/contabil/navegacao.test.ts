import { describe, expect, it } from "vitest";
import { ETAPAS_DO_CONTABIL, SECOES_DO_CONTABIL, etapaDaSecao } from "./navegacao";

// As etapas do de-para e lançamentos (03/11/2026): cada seção antiga cai numa
// etapa, e a ordem é a do trabalho do mês.
describe("etapas do Contábil", () => {
  it("segue a ordem do trabalho do mês", () => {
    expect(ETAPAS_DO_CONTABIL.map((e) => e.chave)).toEqual(["entradas", "pendencias", "depara", "lancamentos", "pagamentos", "saidas", "lote"]);
  });

  it("põe cada seção antiga na sua etapa", () => {
    expect(etapaDaSecao("entradas").chave).toBe("entradas");
    expect(etapaDaSecao("pendencias").chave).toBe("pendencias");
    expect(etapaDaSecao("regras").chave).toBe("depara");
    expect(etapaDaSecao("configuracao").chave).toBe("depara");
    expect(etapaDaSecao("historicos").chave).toBe("depara");
    expect(etapaDaSecao("dominio").chave).toBe("entradas");
    expect(etapaDaSecao("lancamentos").chave).toBe("lancamentos");
    expect(etapaDaSecao("visao").chave).toBe("lancamentos");
    expect(["pagamentos", "pagamentos-lancados", "documentos-lidos", "enviar-pagamentos", "regras-pagamentos"].map((s) => etapaDaSecao(s).chave)).toEqual(["pagamentos", "pagamentos", "pagamentos", "pagamentos", "pagamentos"]);
    expect(etapaDaSecao("saidas").chave).toBe("saidas");
    expect(etapaDaSecao("lote").chave).toBe("lote");
  });

  it("tem os nomes dos passos do SPED Generator (MIG-1085)", () => {
    expect(ETAPAS_DO_CONTABIL.map((e) => e.rotulo)).toEqual(["O que sobe e o que não sobe", "Pendências", "De-para contábil", "Relatório de lançamentos", "Pagamentos sem nota", "Saídas", "Geração em lote"]);
  });

  it("abre a primeira etapa quando a seção não existe", () => {
    expect(etapaDaSecao("gerar").chave).toBe("entradas");
  });

  it("não repete seção entre etapas", () => {
    expect(new Set(SECOES_DO_CONTABIL).size).toBe(SECOES_DO_CONTABIL.length);
  });
});
