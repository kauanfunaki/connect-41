import { describe, expect, it } from "vitest";
import {
  ANOS_DO_PRECO,
  PADRAO_DO_REGIME,
  aliquotasDoPreco,
  calcularPrecoDoItem,
  itemInicial,
  itemParaDigitar,
  lerItem,
  lerPerfil,
  perfilInicial,
  perfilParaDigitar,
  simulacaoSchema,
  type ItemDigitadoDoPreco,
  type ItemDoPreco,
  type PerfilDigitado,
  type PerfilDoPreco,
} from "./precoPorItem";

function perfil(p: Partial<PerfilDigitado> = {}): PerfilDoPreco {
  const r = lerPerfil({ ...perfilInicial(), ...(p.regime ? PADRAO_DO_REGIME[p.regime] : {}), ...p });
  if (!r.ok) throw new Error(JSON.stringify(r.problemas));
  return r.dados;
}
function item(p: Partial<ItemDigitadoDoPreco> = {}): ItemDoPreco {
  const r = lerItem({ ...itemInicial("1"), nome: "Item", precoHoje: "1.000,00", custo: "600,00", ...p });
  if (!r.ok) throw new Error(JSON.stringify(r.problemas));
  return r.dados;
}
function calcular(p: PerfilDoPreco, i: ItemDoPreco) {
  const c = calcularPrecoDoItem(p, i);
  if (!c.ok) throw new Error(c.mensagem);
  return c.resultado;
}
const ano = (r: ReturnType<typeof calcular>, a: number) => r.anos.find((x) => x.ano === a)!;

describe("aliquotasDoPreco", () => {
  const ref = { cbsReferencia: 10.5, ibsReferencia: 18.7 };
  it("2027 é oficial, e a referência digitada não muda o número da lei", () => {
    expect(aliquotasDoPreco(2027, { cbsReferencia: 12, ibsReferencia: 30 })).toEqual({ ano: 2027, cbs: 10.4, ibs: 0.1, origemCbs: "oficial", origemIbs: "oficial" });
  });
  it("2028: IBS oficial e CBS estimada, já com a redução de 0,1 ponto", () => {
    expect(aliquotasDoPreco(2028, ref)).toEqual({ ano: 2028, cbs: 10.4, ibs: 0.1, origemCbs: "estimativa", origemIbs: "oficial" });
  });
  it("de 2029 a 2033 o IBS cresce na proporção em que o ICMS e o ISS saem", () => {
    expect([2029, 2030, 2031, 2032, 2033].map((a) => aliquotasDoPreco(a, ref).ibs)).toEqual([1.87, 3.74, 5.61, 7.48, 18.7]);
    expect(aliquotasDoPreco(2029, ref)).toMatchObject({ cbs: 10.5, origemCbs: "estimativa", origemIbs: "estimativa" });
  });
});

// Os números destes casos foram feitos à mão, passo a passo, fora do código.
describe("calcularPrecoDoItem", () => {
  it("produto no Presumido: R$ 1.000, custo de R$ 600, ICMS 18%", () => {
    const r = calcular(perfil(), item());
    // ICMS 180; PIS/Cofins 3,65% de 820 = 29,93; receita 790,07; lucro 190,07.
    expect(r).toMatchObject({ margemHoje: 24.06, lucroHoje: 190.07, impostosHoje: 209.93 });
    // Compras 480 × 0,9635 + folha 120 = 582,48; receita 767,00; ÷ 0,82 = 935,37.
    expect(ano(r, 2027)).toMatchObject({ custo: 582.48, naNota: 935.37, cbs: 79.77, ibs: 0.77, total: 1015.91, variacao: 1.59 });
    // 2033, sem ICMS: 767,00 + 10,5% + 18,7%.
    expect(ano(r, 2033)).toMatchObject({ naNota: 767, icmsIss: 0, cbs: 80.53, ibs: 143.43, total: 990.96, custoParaQuemCredita: 767 });
  });

  it("serviço no Presumido: R$ 1.000, custo de R$ 400, ISS 5%", () => {
    const r = calcular(perfil(), item({ tipo: "servico", custo: "400" }));
    expect(r.margemHoje).toBe(56.21);
    expect(ano(r, 2027)).toMatchObject({ custo: 388.32, naNota: 933.5, cbs: 92.23, ibs: 0.89, total: 1026.62 });
  });

  it("Real: o PIS/Cofins das compras já volta hoje, então o custo não cai", () => {
    const r = calcular(perfil({ regime: "real" }), item());
    expect(ano(r, 2027)).toMatchObject({ custo: 600, naNota: 907.5, cbs: 77.39, ibs: 0.74, total: 985.63 });
  });

  it("Simples só no DAS: sem aumento de custo, o preço não muda em ano nenhum", () => {
    const r = calcular(perfil({ regime: "simples", dasProduto: "8" }), item());
    for (const a of r.anos) expect(a).toMatchObject({ total: 1000, cbs: 0, ibs: 0, credito: 0, variacao: 0 });
  });

  it("Simples sem o DAS informado não inventa a margem, e o IPI não conta", () => {
    const semDas = calcularPrecoDoItem(perfil({ regime: "simples", dasServico: "6" }), item());
    expect(semDas).toMatchObject({ ok: false, campo: "das", mensagem: expect.stringContaining("DAS dos produtos") });
    const p = perfil({ regime: "simples", dasProduto: "8" });
    expect(calcular(p, item({ ipiHoje: "10", ipiDepois: "10" }))).toEqual(calcular(p, item()));
  });

  it("Simples por fora: sai do DAS o que é PIS/Cofins, e a CBS soma por cima", () => {
    const r = calcular(perfil({ regime: "simples", simplesPorFora: true, dasProduto: "10" }), item());
    const a = ano(r, 2027);
    // Receita 900 × 0,9708 = 873,72; DAS que fica = 10% × (1 − 0,155) = 8,45%.
    expect(a.naNota).toBe(954.36);
    expect(a.cbs).toBe(95.88); // sobre 954,36 menos os 3,4% de ICMS dentro do DAS
    expect(a.total).toBeGreaterThan(1000);
  });

  it("mantém a margem em todos os anos", () => {
    for (const regime of ["presumido", "real"] as const) {
      const r = calcular(perfil({ regime, aumentoDosCustos: "4,1" }), item({ seletivo: "0" }));
      for (const a of r.anos) {
        const receita = a.naNota - a.icmsIss;
        expect(((receita - a.custo) / receita) * 100, `${regime} ${a.ano}`).toBeCloseTo(r.margemHoje, 1);
      }
    }
  });

  it("a redução e o Seletivo entram na conta na ordem da lei", () => {
    const r60 = ano(calcular(perfil(), item({ reducao: 60 })), 2027);
    expect(r60.cbs).toBe(31.91); // 767,00 × 10,4% × 40%
    expect(ano(calcular(perfil(), item({ reducao: 100 })), 2033)).toMatchObject({ cbs: 0, ibs: 0, total: 767 });
    // Seletivo de 10%: 76,70 sobre 767,00; a CBS incide sobre a soma.
    expect(ano(calcular(perfil(), item({ seletivo: "10" })), 2033)).toMatchObject({ seletivo: 76.7, naNota: 843.7, cbs: 88.59 });
  });

  it("IPI por fora some em 2027, a não ser que a pessoa diga que continua", () => {
    const some = ano(calcular(perfil(), item({ ipiHoje: "10" })), 2027);
    const fica = ano(calcular(perfil(), item({ ipiHoje: "10", ipiDepois: "10" })), 2027);
    expect(some.ipi).toBe(0);
    expect(fica.ipi).toBeCloseTo(fica.naNota * 0.1, 1);
  });

  it("ICMS-ST e monofásico: zero na venda é diferente de vazio", () => {
    expect(item({ icmsIss: "0", pisCofins: "0" })).toMatchObject({ icmsIss: 0, pisCofins: 0 });
    expect(item()).toMatchObject({ icmsIss: null, pisCofins: null });
    expect(calcular(perfil(), item({ icmsIss: "0", pisCofins: "0" })).margemHoje).toBe(40);
  });

  it("a margem escolhida substitui a de hoje, e margem negativa também calcula", () => {
    const r = calcular(perfil(), item({ margem: "30" }));
    expect(r).toMatchObject({ margemHoje: 24.06, margemUsada: 30 });
    expect(ano(r, 2033).naNota).toBe(832.11); // 582,48 ÷ 0,70
    expect(calcular(perfil(), item({ custo: "900" })).margemHoje).toBeLessThan(0);
  });

  it("as três partes somam a diferença de 2033, e sem aumento a parte do custo é zero", () => {
    const p = perfil({ aumentoDosCustos: "4,1" });
    const { diferenca2033: d, anos } = calcular(p, item({ margem: "30" }));
    expect(d.reforma + d.custo + d.margem).toBeCloseTo(d.total, 2);
    expect(d.total).toBeCloseTo(anos[6].total - 1000, 2);
    expect(d.custo).toBeGreaterThan(0);
    const sem = calcular(perfil(), item()).diferenca2033;
    expect(Math.abs(sem.custo)).toBeLessThanOrEqual(0.01);
    expect(sem.margem).toBe(0);
  });

  it("o total de cada ano é a soma das parcelas em centavos", () => {
    for (const preco of ["1", "19,99", "333,33", "87.654,32"]) {
      const r = calcular(perfil({ aumentoDosCustos: "4,1" }), item({ precoHoje: preco, custo: "0,57", ipiDepois: "3" }));
      for (const a of r.anos) expect(Math.round(a.total * 100)).toBe(Math.round((a.naNota + a.cbs + a.ibs + a.ipi) * 100));
      expect(r.anos.map((a) => a.ano)).toEqual([...ANOS_DO_PRECO]);
    }
  });
});

describe("o que a pessoa digita", () => {
  it("aponta o campo com problema", () => {
    const r = lerItem({ ...itemInicial("7"), precoHoje: "abc", custo: "0" });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.problemas.map((p) => [p.item, p.campo])).toEqual([["7", "nome"], ["7", "precoHoje"]]);
    const zero = lerItem({ ...itemInicial("7"), nome: "A", precoHoje: "10", custo: "0" });
    if (!zero.ok) expect(zero.problemas[0].campo).toBe("custo");
    expect(zero.ok).toBe(false);
  });

  it("o campo que o regime não usa não barra a conta", () => {
    expect(lerPerfil({ ...perfilInicial(), regime: "simples", icms: "xx" }).ok).toBe(true);
    expect(lerPerfil({ ...perfilInicial(), icms: "xx" }).ok).toBe(false);
  });

  it("gravar e abrir de novo devolve o mesmo cálculo", () => {
    const p = perfil({ regime: "real", aumentoDosCustos: "4,1" });
    const i = item({ margem: "12,5", seletivo: "1", icmsIss: "0", comprasIcms: "12" });
    expect(simulacaoSchema.parse(JSON.parse(JSON.stringify({ versao: 1, perfil: p, itens: [i] })))).toEqual({ versao: 1, perfil: p, itens: [i] });
    expect(lerPerfil(perfilParaDigitar(p))).toEqual({ ok: true, dados: p });
    expect(lerItem(itemParaDigitar(i))).toEqual({ ok: true, dados: i });
  });
});
