import { describe, expect, it } from "vitest";
import {
  aplicarPerfil,
  arredondamentoDoLiquido,
  cprbDoMes,
  dadosDoPerfil,
  dataDePagamento,
  fatorDaCprb,
  lerArredondamento,
  lerCprb,
  lerPagamento,
  patronalDaDesonerada,
  patronalDoDecimoDaDesonerada,
  podeCentralizar,
} from "./parametrosDaEmpresa";

describe("data de pagamento", () => {
  it("lê a forma e o dia", () => {
    expect(lerPagamento("", "")).toEqual({ ok: true, pagamento: null });
    expect(lerPagamento("QUINTO_UTIL", "")).toEqual({ ok: true, pagamento: { forma: "QUINTO_UTIL", dia: null } });
    expect(lerPagamento("DIA_FIXO", "10")).toEqual({ ok: true, pagamento: { forma: "DIA_FIXO", dia: 10 } });
    expect(lerPagamento("DIA_FIXO", "32")).toMatchObject({ ok: false });
  });

  it("5º dia útil do mês seguinte, com sábado útil e sem domingo e feriado", () => {
    // Junho/2027: julho começa numa quinta (1), sex 2, sáb 3, seg 5, ter 6.
    expect(dataDePagamento({ forma: "QUINTO_UTIL", dia: null }, 2027, 6)).toBe("2027-07-06");
    // Dezembro/2026 → janeiro/2027: 1º é feriado (sexta); sáb 2, seg 4, ter 5, qua 6, qui 7.
    expect(dataDePagamento({ forma: "QUINTO_UTIL", dia: null }, 2026, 12)).toBe("2027-01-07");
  });

  it("dia fixo (antes, se cair em domingo ou feriado) e último dia útil", () => {
    expect(dataDePagamento({ forma: "DIA_FIXO", dia: 10 }, 2027, 6)).toBe("2027-07-10");
    // 31 vira o último dia do mês (fevereiro).
    expect(dataDePagamento({ forma: "DIA_FIXO", dia: 31 }, 2027, 1)).toBe("2027-02-27");
    // 30/04/2027 é sexta.
    expect(dataDePagamento({ forma: "ULTIMO_UTIL", dia: null }, 2027, 4)).toBe("2027-04-30");
    // 31/10/2027 é domingo → sábado 30.
    expect(dataDePagamento({ forma: "ULTIMO_UTIL", dia: null }, 2027, 10)).toBe("2027-10-30");
  });
});

describe("arredondamento do líquido", () => {
  it("completa até o próximo múltiplo", () => {
    expect(lerArredondamento("10")).toEqual({ ok: true, passo: 10 });
    expect(lerArredondamento("3")).toMatchObject({ ok: false });
    expect(arredondamentoDoLiquido(3087.57, 10)).toBe(2.43);
    expect(arredondamentoDoLiquido(3087.57, 1)).toBe(0.43);
    expect(arredondamentoDoLiquido(3090, 10)).toBe(0);
    expect(arredondamentoDoLiquido(-5, 10)).toBe(0);
    expect(arredondamentoDoLiquido(3087.57, null)).toBe(0);
  });
});

describe("desoneração da folha", () => {
  it("reoneração gradual: patronal sobe e a CPRB cai", () => {
    expect([2024, 2025, 2026, 2027, 2028].map(patronalDaDesonerada)).toEqual([0, 5, 10, 15, 20]);
    expect([2024, 2025, 2026, 2027, 2028].map(fatorDaCprb)).toEqual([1, 0.8, 0.6, 0.4, 0]);
    expect([2026, 2027, 2028].map(patronalDoDecimoDaDesonerada)).toEqual([0, 0, 20]);
    expect(cprbDoMes(100000, 4.5, 2026)).toEqual({ valor: 2700, aliquotaEfetiva: 2.7 });
    expect(cprbDoMes(100000, 4.5, 2028).valor).toBe(0);
    expect(lerCprb("4,5")).toEqual({ ok: true, aliquota: 4.5 });
    expect(lerCprb("6")).toMatchObject({ ok: false });
    expect(lerCprb("")).toEqual({ ok: true, aliquota: null });
  });
});

describe("centralizadora e perfis", () => {
  it("só centraliza no mesmo CNPJ raiz", () => {
    expect(podeCentralizar({ id: "f", cnpj: "48.291.730/0002-04" }, { id: "m", cnpj: "48.291.730/0001-15" })).toBeNull();
    expect(podeCentralizar({ id: "f", cnpj: "48.291.730/0002-04" }, { id: "x", cnpj: "11.222.333/0001-81" })).toMatch(/raiz/);
    expect(podeCentralizar({ id: "m", cnpj: "48.291.730/0001-15" }, { id: "m", cnpj: "48.291.730/0001-15" })).toMatch(/si mesma/);
  });

  it("o perfil leva só os parâmetros e não leva convenção que sumiu", () => {
    const dados = dadosDoPerfil({ ratAliquota: { toString: () => "3" } as unknown, fap: 1, convencaoId: "c1", bancoCodigo: "341", sabadoDescanso: true });
    expect(dados).toMatchObject({ fap: 1, convencaoId: "c1", sabadoDescanso: true });
    expect("bancoCodigo" in dados).toBe(false);
    expect(aplicarPerfil(dados, new Set(["c2"]))).not.toHaveProperty("convencaoId");
    expect(aplicarPerfil(dados, new Set(["c1"]))).toMatchObject({ convencaoId: "c1", fap: 1 });
  });
});
