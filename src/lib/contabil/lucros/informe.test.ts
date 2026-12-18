import { describe, expect, it } from "vitest";
import { blocosDoInforme, nomeDoInforme, pdfDoInforme } from "./informe";
import { informeDoSocio, PARAMETROS_DA_LEI, resumoPorMesESocio } from "./regras";

const resumo = resumoPorMesESocio(
  [{ id: "1", socioChave: "s1", socioNome: "Sócia Exemplo", socioDocumento: "00000000191", competencia: "2026-03", valorCentavos: 6_000_000, foraDaRetencao: false }],
  PARAMETROS_DA_LEI,
);
const dados = { ano: 2026, empresa: { nome: "Empresa Exemplo", cnpj: "11222333000181" }, socio: { nome: "Sócia Exemplo", documento: "00000000191" }, ...informeDoSocio(resumo, "s1", 2026), emitidoEm: "18/12/2026" };

describe("informe de lucros", () => {
  it("a tabela tem os 12 meses e o total, com o imposto retido", () => {
    const tabela = blocosDoInforme(dados).find((b) => b.tipo === "tabela");
    expect(tabela && tabela.tipo === "tabela" ? tabela.linhas.length : 0).toBe(13);
    expect((tabela && tabela.tipo === "tabela" ? tabela.linhas[12] : []).map((c) => c.replace(/\s/g, " "))).toEqual(["Total do ano", "R$ 60.000,00", "R$ 6.000,00"]);
  });

  it("gera o PDF", async () => {
    const pdf = await pdfDoInforme(dados);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("nome do arquivo sem acento", () => {
    expect(nomeDoInforme(2026, "Sócia Exemplo")).toBe("informe-lucros-2026-Socia-Exemplo.pdf");
  });
});
