import { describe, expect, it } from "vitest";
import { avisoDoLimiteIsento, chaveDoSocio, informeDoSocio, irrfDoMes, PARAMETROS_DA_LEI, resumoPorMesESocio, type PagamentoDeLucro } from "./regras";

const pg = (p: Partial<PagamentoDeLucro>): PagamentoDeLucro => ({
  id: Math.random().toString(),
  socioChave: "s1",
  socioNome: "Sócia A",
  socioDocumento: "00000000191",
  competencia: "2026-03",
  valorCentavos: 3_000_000,
  foraDaRetencao: false,
  ...p,
});

describe("retenção da Lei 15.270/2025", () => {
  it("10% sobre o total do mês quando passa de R$ 50 mil", () => {
    expect(irrfDoMes(5_000_000, "2026-03", false, PARAMETROS_DA_LEI)).toEqual({ passou: false, irrf: 0 });
    expect(irrfDoMes(5_000_001, "2026-03", false, PARAMETROS_DA_LEI)).toEqual({ passou: true, irrf: 500_000 });
  });

  it("não vale antes de 2026 nem para sócio pessoa jurídica", () => {
    expect(irrfDoMes(9_000_000, "2025-12", false, PARAMETROS_DA_LEI).irrf).toBe(0);
    expect(irrfDoMes(9_000_000, "2026-01", true, PARAMETROS_DA_LEI).irrf).toBe(0);
  });

  it("soma os pagamentos do mesmo sócio no mês", () => {
    const r = resumoPorMesESocio([pg({}), pg({}), pg({ socioChave: "s2", socioNome: "Sócio B" })], PARAMETROS_DA_LEI);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ socioChave: "s1", totalCentavos: 6_000_000, passouDoLimite: true, irrfCentavos: 600_000 });
    expect(r[1]).toMatchObject({ socioChave: "s2", totalCentavos: 3_000_000, passouDoLimite: false, irrfCentavos: 0 });
  });

  it("o pagamento da transição (resultado até 2025) fica fora da base", () => {
    const r = resumoPorMesESocio([pg({}), pg({ foraDaRetencao: true })], PARAMETROS_DA_LEI);
    expect(r[0]).toMatchObject({ totalCentavos: 6_000_000, baseCentavos: 3_000_000, passouDoLimite: false, irrfCentavos: 0 });
  });

  it("parâmetros do escritório mudam o limite e a alíquota", () => {
    expect(irrfDoMes(2_000_000, "2026-03", false, { limiteMensalCentavos: 1_000_000, aliquota: 15 }).irrf).toBe(300_000);
  });

  it("sócio CNPJ não retém", () => {
    const r = resumoPorMesESocio([pg({ socioDocumento: "11222333000181", valorCentavos: 9_000_000 })], PARAMETROS_DA_LEI);
    expect(r[0]).toMatchObject({ pessoaJuridica: true, irrfCentavos: 0 });
  });
});

describe("limite isento e informe", () => {
  it("avisa quando o ano passa do limite informado", () => {
    const pagamentos = [pg({}), pg({ competencia: "2026-07" }), pg({ competencia: "2027-01" })];
    expect(avisoDoLimiteIsento(pagamentos, 2026, null)).toBeNull();
    expect(avisoDoLimiteIsento(pagamentos, 2026, { valorCentavos: 5_000_000, base: "CONTABIL" })).toMatchObject({ distribuidoCentavos: 6_000_000, excedeu: true });
  });

  it("o informe tem os 12 meses e o total", () => {
    const resumo = resumoPorMesESocio([pg({}), pg({}), pg({ competencia: "2026-05" })], PARAMETROS_DA_LEI);
    const i = informeDoSocio(resumo, "s1", 2026);
    expect(i.meses).toHaveLength(12);
    expect(i.meses[2]).toEqual({ competencia: "2026-03", valorCentavos: 6_000_000, irrfCentavos: 600_000 });
    expect(i.total).toEqual({ competencia: "Total", valorCentavos: 9_000_000, irrfCentavos: 600_000 });
  });

  it("a chave do sócio sem cadastro cai no documento ou no nome", () => {
    expect(chaveDoSocio({ partnerId: "p1", socioDocumento: null, socioNome: "x" })).toBe("p1");
    expect(chaveDoSocio({ partnerId: null, socioDocumento: "123", socioNome: "x" })).toBe("doc:123");
    expect(chaveDoSocio({ partnerId: null, socioDocumento: null, socioNome: " Ana " })).toBe("nome:ANA");
  });
});
