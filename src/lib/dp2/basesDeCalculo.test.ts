import { describe, expect, it } from "vitest";
import { baseDepoisDosImpostos, formulaDaBase, lerBase, resolverPensaoComIrrf, valorDaBase, valorSobreBase, type BaseDeCalculo } from "./basesDeCalculo";
import { calcularExemplos, exemploDaFormula, FORMULAS } from "./formulas";
import { tabelasDaCompetencia } from "./tabelas";
import { regraDeLancamento, unidadeDoLancamento } from "./rubricas";

const item = (codigo: string, tipo: string, valor: number, papel: string | null = null) => ({ codigo, tipo, valor, papel });
const ITENS = [item("1000", "PROVENTO", 3000, "SALARIO"), item("1410", "PROVENTO", 500), item("5180", "DESCONTO", 280, "INSS"), item("5090", "DESCONTO", 180)];

function exemplos() {
  const t = tabelasDaCompetencia("2026-11");
  if (!t.ok) throw new Error("faltam tabelas");
  return calcularExemplos("2026-11", t.tabelas);
}

describe("bases de cálculo personalizadas (funcionalidade-862)", () => {
  it("lê o cadastro: soma, subtrai e os totais", () => {
    const existentes = new Set(["1000", "1410", "5180"]);
    const r = lerBase({ codigo: "b01", nome: "Base da comissão", termos: "+1000, 1410\n-5180" }, existentes);
    expect(r).toEqual({ ok: true, base: { codigo: "B01", nome: "Base da comissão", termos: [{ codigo: "1000", sinal: 1 }, { codigo: "1410", sinal: 1 }, { codigo: "5180", sinal: -1 }] } });
    expect(lerBase({ codigo: "B02", nome: "Líquido", termos: "+PROVENTOS; -DESCONTOS" }, existentes)).toMatchObject({ ok: true });
    expect(lerBase({ codigo: "B03", nome: "Errada", termos: "+999" }, existentes)).toMatchObject({ ok: false });
    expect(lerBase({ codigo: "B04", nome: "Repetida", termos: "+001, -001" }, existentes)).toMatchObject({ ok: false });
    expect(lerBase({ codigo: "B05", nome: "Vazia", termos: " " }, existentes)).toMatchObject({ ok: false });
  });

  it("soma e subtrai na memória, e a rubrica sai em %", () => {
    const base: BaseDeCalculo = { codigo: "B01", nome: "Salário mais gratificação menos INSS", termos: [{ codigo: "1000", sinal: 1 }, { codigo: "1410", sinal: 1 }, { codigo: "5180", sinal: -1 }] };
    expect(valorDaBase(base, ITENS).valor).toBe(3220);
    const c = valorSobreBase(base, ITENS, 30);
    expect(c.valor).toBe(966);
    expect(c.memoria).toContain("1000 3.000,00");
    expect(c.memoria).toContain("− 5180");
    expect(c.memoria).toContain("× 30% = 966,00");
    // Mudar as rubricas da base muda o resultado.
    expect(valorSobreBase({ ...base, termos: base.termos.slice(0, 1) }, ITENS, 30).valor).toBe(900);
    expect(formulaDaBase(base, new Map([["1000", "Salário"]]))).toBe("1000 Salário + 1410 − 5180");
  });

  it("a base com impostos ou descontos vai depois do INSS e do IRRF", () => {
    const papeis = new Map<string, string | null>([["1000", "SALARIO"], ["5180", "INSS"], ["1410", null]]);
    expect(baseDepoisDosImpostos({ codigo: "B", nome: "B", termos: [{ codigo: "1000", sinal: 1 }, { codigo: "1410", sinal: 1 }] }, papeis)).toBe(false);
    expect(baseDepoisDosImpostos({ codigo: "B", nome: "B", termos: [{ codigo: "1000", sinal: 1 }, { codigo: "5180", sinal: -1 }] }, papeis)).toBe(true);
    expect(baseDepoisDosImpostos({ codigo: "B", nome: "B", termos: [{ codigo: "PROVENTOS", sinal: 1 }, { codigo: "DESCONTOS", sinal: -1 }] }, papeis)).toBe(true);
  });

  it("pensão e IRRF param de mudar juntos", () => {
    // IRRF de 10% sobre (5000 − pensão); pensão de 30% sobre (5000 − IRRF).
    const r = resolverPensaoComIrrf(
      (p) => Math.round((5000 - p) * 0.1 * 100) / 100,
      (irrf) => Math.round((5000 - irrf) * 0.3 * 100) / 100
    );
    expect(r.voltas).toBeLessThan(30);
    expect(Math.abs(r.pensao - (5000 - r.irrf) * 0.3)).toBeLessThan(0.02);
    expect(Math.abs(r.irrf - (5000 - r.pensao) * 0.1)).toBeLessThan(0.02);
  });

  it("a rubrica em % se lança por percentual", () => {
    const r = { papel: null, tipo: "PROVENTO", lancamento: "PERCENTUAL" };
    expect(regraDeLancamento(r)).toEqual({ lancavel: true, porQuantidade: true });
    expect(unidadeDoLancamento(r)).toBe("%");
    expect(unidadeDoLancamento({ papel: null, tipo: "PROVENTO", lancamento: "VALOR" })).toBeNull();
    expect(unidadeDoLancamento({ papel: "PENSAO", tipo: "DESCONTO", lancamento: "PERCENTUAL" })).toBe("%");
  });

  it("no motor: 10% sobre o salário e a pensão de 30% sobre o líquido, com o IRRF já deduzindo a pensão", () => {
    const x = exemplos().sobreBase;
    const salario = x.itens.find((i) => i.papel === "SALARIO")!;
    const gratificacao = x.itens.find((i) => i.codigo === "1410")!;
    expect(gratificacao.valor).toBe(Math.round(salario.valor * 10) / 100);
    expect(gratificacao.referencia).toBe("10%");
    // A gratificação sai antes do INSS: entra na base dele.
    expect(x.baseInss).toBeGreaterThanOrEqual(salario.valor + gratificacao.valor);
    const pensao = x.itens.find((i) => i.papel === "PENSAO")!;
    const irrf = x.itens.find((i) => i.papel === "IRRF")?.valor ?? 0;
    const outros = x.itens.filter((i) => i.tipo === "DESCONTO" && i.papel !== "PENSAO" && i.papel !== "IRRF").reduce((s, i) => s + i.valor, 0);
    expect(Math.abs(pensao.valor - (x.proventos - outros - irrf) * 0.3)).toBeLessThan(0.02);
    expect(pensao.memoria).toContain("Líquido:");
    expect(x.irrf.memoria.join(" ")).toMatch(/pens/i);
    const formula = FORMULAS.find((f) => f.id === "base-de-calculo")!;
    expect(exemploDaFormula(formula, exemplos()).length).toBeGreaterThanOrEqual(2);
  });
});
