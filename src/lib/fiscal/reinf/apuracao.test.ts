import { describe, expect, it } from "vitest";
import {
  apurarReinf,
  ladoDaEmpresa,
  lerRegistroDoFechamento,
  lerResumo,
  mudouDepoisDoFechamento,
  prazoDaCompetencia,
  resumoDaSerie,
  retencoesEmCentavos,
  type NotaDoAcervo,
} from "./apuracao";

const EMPRESA = "11222333000181";
const FILIAL = "11222333000262";
const PRESTADOR_A = "44555666000177";
const PRESTADOR_B = "77888999000155";
const CLIENTE = "12345678000195";

let seq = 0;
function nota(p: Omit<Partial<NotaDoAcervo>, "prestador" | "tomador"> & { prestador?: string; tomador?: string | null; ret?: Record<string, string> | null }): NotaDoAcervo {
  seq++;
  return {
    id: `n${seq}`,
    numero: String(seq),
    serie: null,
    emitidaEm: `2026-10-${String(seq).padStart(2, "0")}`,
    prestador: { documento: p.prestador ?? PRESTADOR_A, nome: `Prestador ${p.prestador ?? PRESTADOR_A}` },
    tomador: { documento: p.tomador === undefined ? EMPRESA : p.tomador, nome: "Tomador" },
    brutoCentavos: p.brutoCentavos === undefined ? 100000 : p.brutoCentavos,
    retencoes: p.ret === undefined ? {} : p.ret,
    cancelada: p.cancelada ?? false,
  };
}

describe("retencoesEmCentavos", () => {
  it("lê os decimais do XML", () => {
    expect(retencoesEmCentavos({ INSS: "110.00", IRRF: "15.5", ISS: "50.00" })).toEqual({ INSS: 11000, IRRF: 1550, ISS: 5000 });
    expect(retencoesEmCentavos(null)).toEqual({});
  });
  it("chave estranha ou valor que não é decimal invalida tudo", () => {
    expect(retencoesEmCentavos({ INSS: "110,00" })).toBeNull();
    expect(retencoesEmCentavos({ IPI: "1.00" })).toBeNull();
    expect(retencoesEmCentavos([])).toBeNull();
  });
});

describe("ladoDaEmpresa", () => {
  it("pelo CNPJ inteiro e, na filial, pela raiz", () => {
    expect(ladoDaEmpresa(EMPRESA, { prestador: { documento: EMPRESA, nome: "" }, tomador: { documento: CLIENTE, nome: null } })).toBe("PRESTOU");
    expect(ladoDaEmpresa(EMPRESA, { prestador: { documento: PRESTADOR_A, nome: "" }, tomador: { documento: EMPRESA, nome: null } })).toBe("TOMOU");
    expect(ladoDaEmpresa(FILIAL, { prestador: { documento: PRESTADOR_A, nome: "" }, tomador: { documento: EMPRESA, nome: null } })).toBe("TOMOU");
    expect(ladoDaEmpresa(EMPRESA, { prestador: { documento: PRESTADOR_A, nome: "" }, tomador: { documento: CLIENTE, nome: null } })).toBeNull();
  });
});

describe("apurarReinf", () => {
  it("separa R-2010, R-4020 e R-2020 e soma por participante", () => {
    const a = apurarReinf(EMPRESA, [
      nota({ prestador: PRESTADOR_A, ret: { INSS: "110.00" } }),
      nota({ prestador: PRESTADOR_A, ret: { INSS: "55.00" }, brutoCentavos: 50000 }),
      nota({ prestador: PRESTADOR_B, ret: { IRRF: "15.00", CSLL: "10.00", PIS: "6.50", COFINS: "30.00" } }),
      nota({ prestador: EMPRESA, tomador: CLIENTE, ret: { INSS: "220.00", IRRF: "30.00" }, brutoCentavos: 200000 }),
      nota({ prestador: PRESTADOR_B, ret: { ISS: "50.00" } }),
    ]);
    expect(a.notasLidas).toBe(5);
    expect(a.r2010).toHaveLength(1);
    expect(a.r2010[0]).toMatchObject({ documento: PRESTADOR_A, brutoCentavos: 150000, retidoCentavos: 16500 });
    expect(a.r2010[0].notas.map((n) => n.retidoCentavos)).toEqual([11000, 5500]);
    expect(a.r4020).toEqual([
      expect.objectContaining({ documento: PRESTADOR_B, retidoCentavos: 6150, porTributo: { IRRF: 1500, CSLL: 1000, PIS: 650, COFINS: 3000 } }),
    ]);
    // O IR retido pelo cliente é declarado por ele: só o INSS vira R-2020.
    expect(a.r2020).toEqual([expect.objectContaining({ documento: CLIENTE, brutoCentavos: 200000, retidoCentavos: 22000 })]);
    expect(a.pendencias).toEqual([]);
  });

  it("canceladas não entram nem contam", () => {
    const a = apurarReinf(EMPRESA, [nota({ ret: { INSS: "110.00" }, cancelada: true })]);
    expect(a).toMatchObject({ r2010: [], notasLidas: 0 });
  });

  it("o que não dá para declarar vira pendência, com o motivo", () => {
    const a = apurarReinf(EMPRESA, [
      nota({ ret: { INSS: "11,00" } }),
      nota({ prestador: "12345678901", ret: { IRRF: "15.00" } }),
      nota({ prestador: PRESTADOR_A, tomador: CLIENTE, ret: { INSS: "1.00" } }),
      nota({ ret: { INSS: "1.00" }, brutoCentavos: null }),
      nota({ prestador: EMPRESA, tomador: null, ret: { INSS: "1.00" } }),
    ]);
    expect(a.r2010).toEqual([]);
    expect(a.pendencias.map((p) => p.texto)).toEqual([
      expect.stringContaining("não foram lidas"),
      expect.stringContaining("R-4010"),
      expect.stringContaining("não aparece"),
      expect.stringContaining("valor bruto"),
      expect.stringContaining("tomador não tem CNPJ"),
    ]);
  });

  it("o resumo da série e o aviso de mudança depois do fechamento", () => {
    const a = apurarReinf(EMPRESA, [nota({ ret: { INSS: "110.00", IRRF: "15.00" } })]);
    const r2 = resumoDaSerie(a, "R2000");
    expect(r2).toEqual({ eventos: 1, brutoCentavos: 100000, retidoCentavos: 11000 });
    expect(resumoDaSerie(a, "R4000")).toEqual({ eventos: 1, brutoCentavos: 100000, retidoCentavos: 1500 });
    expect(mudouDepoisDoFechamento(lerResumo(JSON.parse(JSON.stringify(r2))), r2)).toBe(false);
    expect(mudouDepoisDoFechamento(r2, { ...r2, retidoCentavos: 1 })).toBe(true);
    expect(mudouDepoisDoFechamento(lerResumo("x"), r2)).toBe(false);
  });
});

describe("lerRegistroDoFechamento", () => {
  const base = { serie: "R2000", competencia: "2026-10", recibo: "12345-67-8910-1112-13141", enviadoEm: "2026-11-14" };
  it("aceita o registro", () => {
    expect(lerRegistroDoFechamento(base, "2026-11-30")).toEqual({ ok: true, serie: "R2000", competencia: "2026-10", recibo: "12345-67-8910-1112-13141", enviadoEm: "2026-11-14", semMovimento: false });
    expect(lerRegistroDoFechamento({ ...base, semMovimento: "1" }, "2026-11-30")).toMatchObject({ ok: true, semMovimento: true });
  });
  it("recusa série, recibo, data futura e envio antes da competência", () => {
    expect(lerRegistroDoFechamento({ ...base, serie: "R9000" }, "2026-11-30").ok).toBe(false);
    expect(lerRegistroDoFechamento({ ...base, recibo: "" }, "2026-11-30").ok).toBe(false);
    expect(lerRegistroDoFechamento({ ...base, enviadoEm: "2026-12-01" }, "2026-11-30").ok).toBe(false);
    expect(lerRegistroDoFechamento({ ...base, enviadoEm: "2026-09-30" }, "2026-11-30").ok).toBe(false);
    expect(lerRegistroDoFechamento({ ...base, competencia: "2026-12" }, "2026-11-30").ok).toBe(false);
  });
});

it("prazo: dia 15 do mês seguinte", () => {
  expect(prazoDaCompetencia("2026-10")).toBe("2026-11-15");
  expect(prazoDaCompetencia("2026-12")).toBe("2027-01-15");
});
