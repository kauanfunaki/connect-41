import { describe, expect, it } from "vitest";
import aliquotaUniao2026 from "./gabarito/aliquota-uniao-2026.json";
import aliquotaUf2026 from "./gabarito/aliquota-uf-2026.json";
import aliquotaMunicipio2026 from "./gabarito/aliquota-municipio-2026.json";
import {
  CRONOGRAMA_DA_REFORMA,
  FONTES_DO_CRONOGRAMA,
  REDUCAO_DA_CBS_2027_2028,
  REFERENCIA_DA_CBS_2027,
  anoDoCronograma,
  citarFonte,
  referenciaCompleta,
} from "./cronograma";
import { lerAliquotaDeReferencia, montarPedido, itemVazio } from "./regras";

describe("cronograma da reforma", () => {
  it("2026 é o ano de teste: CBS 0,9% e IBS estadual 0,1% (LC 214/2025, arts. 343 e 346)", () => {
    const a = anoDoCronograma(2026)!;
    expect(a.cbs.valor).toBe(0.9);
    expect(a.ibsUf.valor).toBe(0.1);
    expect(a.ibsMun.valor).toBe(0);
    expect(a.cbs.fonte?.norma).toContain("art. 346");
    expect(a.ibsUf.fonte?.norma).toContain("art. 343");
  });

  it("2026 bate com a base da calculadora oficial (as respostas reais do serviço)", () => {
    const a = anoDoCronograma(2026)!;
    expect(lerAliquotaDeReferencia(aliquotaUniao2026)).toBe(a.cbs.valor);
    expect(lerAliquotaDeReferencia(aliquotaUf2026)).toBe(a.ibsUf.valor);
    expect(lerAliquotaDeReferencia(aliquotaMunicipio2026)).toBe(a.ibsMun.valor);
  });

  it("2027: a referência de 10,5% do Senado menos 0,1 ponto dá a CBS de 10,4%", () => {
    expect(REFERENCIA_DA_CBS_2027).toBe(10.5);
    expect(REDUCAO_DA_CBS_2027_2028).toBe(0.1);
    const a = anoDoCronograma(2027)!;
    expect(a.cbs.valor).toBe(10.4);
    expect(a.cbs.fonte?.norma).toContain("PRS 76/2026");
    expect(a.cbs.fonte?.data).toBe("09/12/2026");
  });

  it("2027 e 2028: IBS de 0,05% estadual e 0,05% municipal (LC 214/2025, art. 344)", () => {
    for (const ano of [2027, 2028]) {
      const a = anoDoCronograma(ano)!;
      expect(a.ibsUf.valor).toBe(0.05);
      expect(a.ibsMun.valor).toBe(0.05);
      expect(a.ibsUf.fonte?.norma).toContain("art. 344");
    }
    // CBS de 2027 + IBS de 2027 = a referência que o Senado fixou.
    const a = anoDoCronograma(2027)!;
    expect(Math.round((a.cbs.valor! + a.ibsUf.valor! + a.ibsMun.valor!) * 100) / 100).toBe(10.5);
  });

  it("o que não tem número oficial fica a confirmar, sem estimativa", () => {
    expect(anoDoCronograma(2028)!.cbs.valor).toBeNull();
    for (const ano of [2029, 2030, 2031, 2032, 2033]) {
      const a = anoDoCronograma(ano)!;
      expect([a.cbs.valor, a.ibsUf.valor, a.ibsMun.valor]).toEqual([null, null, null]);
    }
  });

  it("de 2029 a 2032 o ICMS e o ISS caem a 90%, 80%, 70% e 60%; em 2033 deixam de existir", () => {
    expect(anoDoCronograma(2029)!.tributosAntigos).toContain("90%");
    expect(anoDoCronograma(2030)!.tributosAntigos).toContain("80%");
    expect(anoDoCronograma(2031)!.tributosAntigos).toContain("70%");
    expect(anoDoCronograma(2032)!.tributosAntigos).toContain("60%");
    expect(anoDoCronograma(2033)!.tributosAntigos).toContain("deixam de existir");
  });

  it("cobre 2026 a 2033 em ordem, e toda alíquota com número tem fonte", () => {
    expect(CRONOGRAMA_DA_REFORMA.map((a) => a.ano)).toEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033]);
    for (const a of CRONOGRAMA_DA_REFORMA)
      for (const t of [a.cbs, a.ibsUf, a.ibsMun]) if (t.valor !== null) expect(t.fonte?.url).toMatch(/^https:\/\/www(12)?\.(planalto\.gov|senado\.leg)\.br\//);
    for (const f of FONTES_DO_CRONOGRAMA) expect(f.url).toMatch(/^https:\/\//);
  });

  it("fora do cronograma não há alíquota", () => {
    expect(anoDoCronograma(2025)).toBeNull();
    expect(anoDoCronograma(2034)).toBeNull();
  });
});

describe("referenciaCompleta", () => {
  it("2027 sem nada na base da Receita: tudo vem da lei, com as fontes", () => {
    const r = referenciaCompleta({ cbs: null, ibsUf: null, ibsMun: null }, "2027-03-10");
    expect(r.aliquotas).toEqual({ cbs: 10.4, ibsUf: 0.05, ibsMun: 0.05 });
    expect(r.origem).toEqual({ cbs: "lei", ibsUf: "lei", ibsMun: "lei" });
    expect(r.aConfirmar).toEqual([]);
    expect(r.fontes.map((f) => f.norma)).toEqual([expect.stringContaining("PRS 76/2026"), "LC 214/2025, art. 344"]);
  });

  it("a da Receita vence a da lei quando a base dela tem", () => {
    const r = referenciaCompleta({ cbs: 10.3, ibsUf: null, ibsMun: null }, "2027-03-10");
    expect(r.aliquotas.cbs).toBe(10.3);
    expect(r.origem.cbs).toBe("receita");
    expect(r.origem.ibsUf).toBe("lei");
  });

  it("sem resposta da Receita (null), usa a lei", () => {
    expect(referenciaCompleta(null, "2027-01-01").aliquotas.cbs).toBe(10.4);
  });

  it("2028: IBS da lei e a CBS a confirmar", () => {
    const r = referenciaCompleta(null, "2028-06-30");
    expect(r.aliquotas).toEqual({ cbs: null, ibsUf: 0.05, ibsMun: 0.05 });
    expect(r.aConfirmar).toEqual(["CBS"]);
  });

  it("2030: tudo a confirmar", () => {
    expect(referenciaCompleta(null, "2030-01-01").aConfirmar).toEqual(["CBS", "IBS estadual", "IBS municipal"]);
  });

  it("data inválida não inventa alíquota", () => {
    expect(referenciaCompleta(null, "2027-02-30").aliquotas).toEqual({ cbs: null, ibsUf: null, ibsMun: null });
  });

  it("as alíquotas de 2027 da lei montam um pedido válido para a calculadora", () => {
    const { aliquotas: a } = referenciaCompleta(null, "2027-03-10");
    const campo = (v: number | null) => String(v).replace(".", ",");
    const r = montarPedido(
      {
        data: "2027-03-10",
        uf: "RS",
        municipio: "4314902",
        itens: [{ ...itemVazio("1"), codigo: "10063021", cClassTrib: "200003", base: "100" }],
        aliquotas: { cbs: campo(a.cbs), ibsUf: campo(a.ibsUf), ibsMun: campo(a.ibsMun) },
      },
      "t"
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pedido.itens[0].aliquotasNominais).toEqual({ cbs: 10.4, ibsEstadual: 0.05, ibsMunicipal: 0.05 });
  });

  it("cita a norma com a data", () => {
    expect(citarFonte({ norma: "LC 214/2025, art. 344", data: "16/01/2025", url: "https://x" })).toBe("LC 214/2025, art. 344 (16/01/2025)");
  });
});
