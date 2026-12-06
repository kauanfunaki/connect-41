import { describe, expect, it } from "vitest";
import { ABAS_DE_CONTRIBUICOES, encerradasSemArquivo, hrefDeContribuicoes, mesesDasGeracoes, mesesDoAno, TELAS_DE_CONTRIBUICOES, telaDaAbaDeContribuicoes, type GeracaoDoAno } from "./contribuicoes";

// Contribuições em abas (04/12/2026, MIG-1056, fase 3, desenho B).
describe("as abas de Contribuições", () => {
  it("na ordem do SPED Generator", () => {
    expect(ABAS_DE_CONTRIBUICOES.map((a) => a.rotulo)).toEqual(["Parâmetros e ajustes", "Fechamento", "Demonstrativo", "Gerar arquivo"]);
  });
  // Duas telas desde 06/12/2026 (MEL-1132, seção 4 A).
  it("duas telas, com duas abas cada, e toda aba numa tela só", () => {
    expect(TELAS_DE_CONTRIBUICOES.map((t) => [t.rotulo, t.abas])).toEqual([
      ["Ajustes e arquivo", ["parametros", "sped"]],
      ["Fechamento e demonstrativo", ["fechamento", "demonstrativo"]],
    ]);
    expect(TELAS_DE_CONTRIBUICOES.flatMap((t) => t.abas).sort()).toEqual(ABAS_DE_CONTRIBUICOES.map((a) => a.chave).sort());
    expect(telaDaAbaDeContribuicoes("sped").rotulo).toBe("Ajustes e arquivo");
    expect(telaDaAbaDeContribuicoes("demonstrativo").rotulo).toBe("Fechamento e demonstrativo");
  });
  it("sem recorte, o endereço de cada aba é o do menu", () => {
    expect(ABAS_DE_CONTRIBUICOES.map((a) => hrefDeContribuicoes(a.chave))).toEqual(ABAS_DE_CONTRIBUICOES.map((a) => a.href));
  });
  it("o motor recebe a raiz e o mês; a etapa local, a empresa e o mês", () => {
    const recorte = { raiz: "11222333", empresa: "empresa-1", competencia: "2026-11" };
    expect(hrefDeContribuicoes("parametros", recorte)).toBe("/sped-fiscal/motor/contribuicoes?raiz=11222333&competencia=2026-11");
    expect(hrefDeContribuicoes("demonstrativo", recorte)).toBe("/sped-fiscal/motor/contribuicoes?raiz=11222333&competencia=2026-11&aba=demonstrativo");
    expect(hrefDeContribuicoes("fechamento", recorte)).toBe("/sped-fiscal/fechamento?empresa=empresa-1&competencia=2026-11");
    expect(hrefDeContribuicoes("sped", recorte)).toBe("/sped-fiscal/gerar?empresa=empresa-1&competencia=2026-11&obrigacao=contribuicoes");
  });
  it("o ano só vai para o Fechamento, que aceita o período anual", () => {
    const recorte = { raiz: "11222333", empresa: "empresa-1", competencia: "2026" };
    expect(hrefDeContribuicoes("fechamento", recorte)).toBe("/sped-fiscal/fechamento?empresa=empresa-1&competencia=2026");
    expect(hrefDeContribuicoes("parametros", recorte)).toBe("/sped-fiscal/motor/contribuicoes?raiz=11222333");
    expect(hrefDeContribuicoes("sped", recorte)).toBe("/sped-fiscal/gerar?empresa=empresa-1&obrigacao=contribuicoes");
  });
});

describe("as gerações do ano na aba SPED Contribuições", () => {
  const geracao = (competencia: string, pedidaEm: string, mudanca: Partial<GeracaoDoAno> = {}): GeracaoDoAno => ({ id: `${competencia}-${pedidaEm}`, competencia, estado: "CONCLUIDA", tipoSped: "0", pedidaEm, arquivo: `efd-${competencia}.txt`, ...mudanca });
  it("as 12 competências, de janeiro a dezembro", () => {
    expect(mesesDoAno("2026")).toHaveLength(12);
    expect(mesesDoAno("2026")[0]).toBe("2026-01");
    expect(mesesDoAno("2026")[11]).toBe("2026-12");
  });
  it("a última geração pedida e a última com arquivo de cada mês; sem geração, vazio", () => {
    const meses = mesesDasGeracoes("2026", [
      geracao("2026-03", "2026-04-05T10:00:00.000Z"),
      geracao("2026-03", "2026-04-20T10:00:00.000Z", { estado: "PRECISA_DE_GENTE", arquivo: null, tipoSped: "1" }),
      geracao("2026-05", "2026-06-02T10:00:00.000Z", { estado: "PENDENTE", arquivo: null }),
    ], new Date(2026, 11, 4));
    const marco = meses.find((m) => m.competencia === "2026-03")!;
    expect(marco.ultima?.estado).toBe("PRECISA_DE_GENTE");
    expect(marco.comArquivo?.arquivo).toBe("efd-2026-03.txt");
    expect(meses.find((m) => m.competencia === "2026-05")?.comArquivo).toBeNull();
    expect(meses.find((m) => m.competencia === "2026-01")?.ultima).toBeNull();
  });
  it("conta sem arquivo só as competências encerradas", () => {
    const meses = mesesDasGeracoes("2026", [geracao("2026-01", "2026-02-10T10:00:00.000Z")], new Date(2026, 3, 15));
    // Em abril: janeiro tem arquivo; fevereiro e março estão encerrados sem; abril em diante ainda não.
    expect(meses.filter((m) => m.encerrada).map((m) => m.competencia)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(encerradasSemArquivo(meses)).toBe(2);
  });
});
