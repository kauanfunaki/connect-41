import { describe, expect, it } from "vitest";
import { apurarPresumido, apurarReal, excedenteDoTrimestre, presuncaoComAcrescimo, quotasPossiveis, type EntradaDoPresumido, type EntradaDoReal } from "./calculo";
import { acrescimoVigente, codigoDoDarf } from "./parametros";
import { validarEntrada } from "./entrada";
import { sugerirReceita } from "./receitaDoAcervo";

// Os casos foram conferidos à mão (18/12/2026, FUN-900). Valores em centavos.
const R = (reais: number) => Math.round(reais * 100);

function presumido(p: Partial<EntradaDoPresumido> = {}): EntradaDoPresumido {
  return {
    regime: "PRESUMIDO",
    ano: 2025,
    trimestre: 1,
    meses: 3,
    aliquotaCsll: 900,
    retencoes: { irrf: 0, csll: 0 },
    quotas: 1,
    receitas: [],
    outras: { financeiras: 0, ganhosDeCapital: 0, demais: 0 },
    lc224: { aplicar: true, receitaAnteriorNoAno: 0, excedenteJaConsiderado: 0 },
    ...p,
  };
}

function real(p: Partial<EntradaDoReal> = {}): EntradaDoReal {
  return {
    regime: "REAL",
    enquadramento: "OBRIGADA",
    ano: 2025,
    trimestre: 1,
    meses: 3,
    aliquotaCsll: 900,
    retencoes: { irrf: 0, csll: 0 },
    quotas: 1,
    lucroAntes: 0,
    irpj: { adicoes: 0, exclusoes: 0, prejuizoAnterior: 0 },
    csll: { adicoes: 0, exclusoes: 0, baseNegativaAnterior: 0 },
    ...p,
  };
}

describe("lucro presumido", () => {
  it("serviços de R$ 1 milhão no trimestre: base 32%, IRPJ com adicional e CSLL 9%", () => {
    // Base: 1.000.000 × 32% = 320.000. IRPJ 15% = 48.000; adicional
    // (320.000 − 60.000) × 10% = 26.000; total 74.000. CSLL: 320.000 × 9% = 28.800.
    const r = apurarPresumido(presumido({ receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(1_000_000) }] }));
    expect(r.irpj.base).toBe(R(320_000));
    expect(r.irpj.imposto).toBe(R(74_000));
    expect(r.csll.base).toBe(R(320_000));
    expect(r.csll.imposto).toBe(R(28_800));
    expect(r.darfs.map((d) => [d.codigo, d.centavos])).toEqual([
      ["2089", R(74_000)],
      ["2372", R(28_800)],
    ]);
  });

  it("comércio de R$ 500 mil: base 8% sem adicional, CSLL sobre 12%", () => {
    // IRPJ: 500.000 × 8% = 40.000 × 15% = 6.000 (40.000 < 60.000, sem adicional).
    // CSLL: 500.000 × 12% = 60.000 × 9% = 5.400.
    const r = apurarPresumido(presumido({ receitas: [{ atividade: "COMERCIO_INDUSTRIA", centavos: R(500_000) }] }));
    expect(r.irpj.base).toBe(R(40_000));
    expect(r.irpj.imposto).toBe(R(6_000));
    expect(r.irpj.memoria.find((l) => l.rotulo === "Adicional (10%)")?.centavos).toBe(0);
    expect(r.csll.base).toBe(R(60_000));
    expect(r.csll.imposto).toBe(R(5_400));
  });

  it("outras receitas entram por inteiro e as retenções saem do imposto", () => {
    // Serviços 1.000.000 → base 320.000; + financeiras 10.000 = 330.000.
    // IRPJ: 49.500 + (330.000 − 60.000) × 10% = 27.000 → 76.500 − IRRF 15.000 = 61.500.
    // CSLL: 330.000 × 9% = 29.700 − 10.000 retida = 19.700.
    const r = apurarPresumido(
      presumido({
        receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(1_000_000) }],
        outras: { financeiras: R(10_000), ganhosDeCapital: 0, demais: 0 },
        retencoes: { irrf: R(15_000), csll: R(10_000) },
      }),
    );
    expect(r.irpj.imposto).toBe(R(76_500));
    expect(r.irpj.devido).toBe(R(61_500));
    expect(r.csll.imposto).toBe(R(29_700));
    expect(r.csll.devido).toBe(R(19_700));
  });

  it("retenção maior que o imposto vira saldo negativo, sem DARF", () => {
    // Comércio 100.000: IRPJ 8.000 × 15% = 1.200; IRRF 2.000 → saldo negativo de 800.
    const r = apurarPresumido(presumido({ receitas: [{ atividade: "COMERCIO_INDUSTRIA", centavos: R(100_000) }], retencoes: { irrf: R(2_000), csll: 0 } }));
    expect(r.irpj.devido).toBe(0);
    expect(r.irpj.saldoNegativo).toBe(R(800));
    expect(r.darfs.map((d) => d.tributo)).toEqual(["CSLL"]);
  });

  it("adicional proporcional quando o período tem menos de 3 meses", () => {
    // Um mês: limite de 20.000. Serviços 200.000 → base 64.000: 9.600 + 4.400 = 14.000.
    const r = apurarPresumido(presumido({ meses: 1, receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(200_000) }] }));
    expect(r.irpj.imposto).toBe(R(14_000));
  });

  it("LC 224/2025: acréscimo de 10% na parcela acima do limite proporcional", () => {
    // 2º tri/2026: anterior 1.000.000 + trimestre 2.000.000 = 3.000.000; limite
    // acumulado 2.500.000 → excedente 500.000. IRPJ: 1.500.000 × 32% = 480.000
    // + 500.000 × 35,2% = 176.000 → base 656.000; 98.400 + 59.600 = 158.000.
    // CSLL (vigente desde 01/04/2026): 656.000 × 9% = 59.040.
    const r = apurarPresumido(
      presumido({
        ano: 2026,
        trimestre: 2,
        receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(2_000_000) }],
        lc224: { aplicar: true, receitaAnteriorNoAno: R(1_000_000), excedenteJaConsiderado: 0 },
      }),
    );
    expect(r.excedenteDoTrimestre).toBe(R(500_000));
    expect(r.irpj.base).toBe(R(656_000));
    expect(r.irpj.imposto).toBe(R(158_000));
    expect(r.csll.base).toBe(R(656_000));
    expect(r.csll.imposto).toBe(R(59_040));
  });

  it("LC 224/2025: no 1º tri/2026 só o IRPJ tem o acréscimo; desmarcado, nenhum", () => {
    // Receita 2.000.000, limite do 1º trimestre 1.250.000 → excedente 750.000.
    // IRPJ comércio: 1.250.000 × 8% = 100.000 + 750.000 × 8,8% = 66.000 → 166.000.
    // CSLL sem acréscimo: 2.000.000 × 12% = 240.000.
    const base = { ano: 2026, trimestre: 1 as const, receitas: [{ atividade: "COMERCIO_INDUSTRIA" as const, centavos: R(2_000_000) }] };
    const r = apurarPresumido(presumido(base));
    expect(r.irpj.base).toBe(R(166_000));
    expect(r.csll.base).toBe(R(240_000));
    const sem = apurarPresumido(presumido({ ...base, lc224: { aplicar: false, receitaAnteriorNoAno: 0, excedenteJaConsiderado: 0 } }));
    expect(sem.irpj.base).toBe(R(160_000));
  });

  it("LC 224/2025: o excedente reparte-se pela receita de cada atividade", () => {
    // 1º tri/2026: comércio 1.000.000 + serviços 1.000.000; excedente 750.000,
    // metade em cada. IRPJ: 625.000 × 8% = 50.000 + 375.000 × 8,8% = 33.000
    // + 625.000 × 32% = 200.000 + 375.000 × 35,2% = 132.000 → 415.000.
    const r = apurarPresumido(
      presumido({
        ano: 2026,
        receitas: [
          { atividade: "COMERCIO_INDUSTRIA", centavos: R(1_000_000) },
          { atividade: "SERVICOS_GERAIS", centavos: R(1_000_000) },
        ],
      }),
    );
    expect(r.irpj.base).toBe(R(415_000));
  });
});

describe("limite proporcional da LC 224/2025", () => {
  it("desconta o excedente que os trimestres anteriores já levaram", () => {
    // 3º tri: acumulado 4.500.000, limite 3.750.000 → 750.000; já levados 500.000 → 250.000.
    expect(excedenteDoTrimestre({ trimestre: 3, receitaDoTrimestre: R(1_500_000), receitaAnteriorNoAno: R(3_000_000), excedenteJaConsiderado: R(500_000) })).toBe(R(250_000));
    // Abaixo do limite: zero.
    expect(excedenteDoTrimestre({ trimestre: 1, receitaDoTrimestre: R(1_000_000), receitaAnteriorNoAno: 0, excedenteJaConsiderado: 0 })).toBe(0);
  });

  it("vigências: 10% em 2026 (CSLL desde abril), 20% em 2027 (CSLL desde abril)", () => {
    expect(acrescimoVigente("IRPJ", "2025-10-01")).toBeNull();
    expect(acrescimoVigente("IRPJ", "2026-01-01")?.pontos).toBe(1000);
    expect(acrescimoVigente("CSLL", "2026-01-01")).toBeNull();
    expect(acrescimoVigente("CSLL", "2026-04-01")?.pontos).toBe(1000);
    expect(acrescimoVigente("IRPJ", "2027-01-01")?.pontos).toBe(2000);
    expect(acrescimoVigente("CSLL", "2027-01-01")?.pontos).toBe(1000);
    expect(acrescimoVigente("CSLL", "2027-04-01")?.pontos).toBe(2000);
    expect(presuncaoComAcrescimo(3200, 1000)).toBe(3520);
    expect(presuncaoComAcrescimo(160, 2000)).toBe(192);
  });
});

describe("lucro real trimestral", () => {
  it("compensação de prejuízo limitada a 30% do lucro ajustado", () => {
    // Lucro 200.000 + adições 50.000 − exclusões 10.000 = 240.000. Prejuízo
    // anterior 100.000, limite 30% = 72.000 → lucro real 168.000.
    // IRPJ: 25.200 + (168.000 − 60.000) × 10% = 10.800 → 36.000. Sobra 28.000 de prejuízo.
    // CSLL: 240.000 (sem base negativa) × 9% = 21.600.
    const r = apurarReal(
      real({
        lucroAntes: R(200_000),
        irpj: { adicoes: R(50_000), exclusoes: R(10_000), prejuizoAnterior: R(100_000) },
        csll: { adicoes: R(50_000), exclusoes: R(10_000), baseNegativaAnterior: 0 },
      }),
    );
    expect(r.irpj.base).toBe(R(168_000));
    expect(r.irpj.imposto).toBe(R(36_000));
    expect(r.prejuizoParaFrente).toBe(R(28_000));
    expect(r.csll.base).toBe(R(240_000));
    expect(r.csll.imposto).toBe(R(21_600));
    expect(r.darfs.map((d) => d.codigo)).toEqual(["0220", "6012"]);
  });

  it("prejuízo menor que o limite é compensado por inteiro", () => {
    // Ajustado 100.000, limite 30.000, prejuízo 20.000 → lucro real 80.000:
    // 12.000 + 2.000 = 14.000.
    const r = apurarReal(real({ lucroAntes: R(100_000), irpj: { adicoes: 0, exclusoes: 0, prejuizoAnterior: R(20_000) } }));
    expect(r.irpj.base).toBe(R(80_000));
    expect(r.irpj.imposto).toBe(R(14_000));
    expect(r.prejuizoParaFrente).toBe(0);
  });

  it("prejuízo no trimestre: nada a pagar e o prejuízo soma ao saldo", () => {
    const r = apurarReal(real({ lucroAntes: -R(50_000), irpj: { adicoes: 0, exclusoes: 0, prejuizoAnterior: R(10_000) } }));
    expect(r.irpj.devido).toBe(0);
    expect(r.csll.devido).toBe(0);
    expect(r.prejuizoParaFrente).toBe(R(60_000));
    expect(r.baseNegativaParaFrente).toBe(R(50_000));
    expect(r.darfs).toEqual([]);
  });

  it("CSLL de financeira a 15% e os códigos do DARF", () => {
    const r = apurarReal(real({ enquadramento: "FINANCEIRA", aliquotaCsll: 1500, lucroAntes: R(100_000) }));
    expect(r.csll.imposto).toBe(R(15_000));
    expect(r.darfs.map((d) => d.codigo)).toEqual(["1599", "2030"]);
    expect(codigoDoDarf("IRPJ", "REAL", "OPTANTE").codigo).toBe("3373");
  });
});

describe("DARF e quotas", () => {
  it("vencimento no último dia útil do mês seguinte e três quotas iguais", () => {
    // IRPJ devido 59.000 no 1º tri/2025: 19.666,68 + 19.666,66 + 19.666,66.
    // Abril/2025 termina numa quarta (30); maio, num sábado (vence 30, sexta); junho, numa segunda (30).
    const r = apurarPresumido(
      presumido({ quotas: 3, receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(1_000_000) }], retencoes: { irrf: R(15_000), csll: 0 } }),
    );
    const irpj = r.darfs.find((d) => d.tributo === "IRPJ")!;
    expect(irpj.periodoDeApuracao).toBe("2025-03-31");
    expect(irpj.vencimento).toBe("2025-04-30");
    expect(irpj.quotas.map((q) => [q.vencimento, q.centavos])).toEqual([
      ["2025-04-30", 1_966_668],
      ["2025-05-30", 1_966_666],
      ["2025-06-30", 1_966_666],
    ]);
    expect(r.avisos.some((a) => a.includes("Selic"))).toBe(true);
  });

  it("4º trimestre vence em janeiro do ano seguinte", () => {
    const r = apurarPresumido(presumido({ trimestre: 4, receitas: [{ atividade: "SERVICOS_GERAIS", centavos: R(100_000) }] }));
    expect(r.darfs[0].periodoDeApuracao).toBe("2025-12-31");
    expect(r.darfs[0].vencimento).toBe("2026-01-30");
  });

  it("abaixo de R$ 2.000 é quota única; nenhuma quota abaixo de R$ 1.000", () => {
    expect(quotasPossiveis(R(1_999.99), 3)).toBe(1);
    expect(quotasPossiveis(R(2_500), 3)).toBe(2);
    expect(quotasPossiveis(R(3_000), 3)).toBe(3);
    expect(quotasPossiveis(R(50_000), 1)).toBe(1);
  });
});

describe("entrada da tela", () => {
  it("recusa alíquota da CSLL fora da lista e soma atividades repetidas", () => {
    expect(validarEntrada({ ...presumido(), aliquotaCsll: 1000 }).ok).toBe(false);
    const ok = validarEntrada({
      ...presumido(),
      receitas: [
        { atividade: "SERVICOS_GERAIS", centavos: 100 },
        { atividade: "SERVICOS_GERAIS", centavos: 50 },
      ],
    });
    expect(ok.ok && ok.entrada.regime === "PRESUMIDO" && ok.entrada.receitas).toEqual([{ atividade: "SERVICOS_GERAIS", centavos: 150 }]);
  });
});

describe("receita sugerida pelo acervo", () => {
  it("separa serviços e vendas e deixa de fora o que não é receita", () => {
    const s = sugerirReceita([
      { tipo: "NFSE", situacao: "AUTORIZADA", centavos: R(1_000), cfops: null, finalidade: null, retencoes: { IRRF: "15.00", CSLL: "10.00" } },
      { tipo: "NFSE", situacao: "CANCELADA", centavos: R(500), cfops: null, finalidade: null, retencoes: null },
      { tipo: "NFE", situacao: "AUTORIZADA", centavos: R(2_000), cfops: "5102", finalidade: "1", retencoes: null },
      { tipo: "NFE", situacao: "AUTORIZADA", centavos: R(300), cfops: "5915,5949", finalidade: "1", retencoes: null },
      { tipo: "NFE", situacao: "AUTORIZADA", centavos: R(400), cfops: "5102", finalidade: "4", retencoes: null },
      { tipo: "NFCE", situacao: "AUTORIZADA", centavos: null, cfops: null, finalidade: null, retencoes: null },
    ]);
    expect(s.receitas).toEqual([
      { atividade: "COMERCIO_INDUSTRIA", centavos: R(2_000), notas: 1 },
      { atividade: "SERVICOS_GERAIS", centavos: R(1_000), notas: 1 },
    ]);
    expect(s.retencoes).toEqual({ irrf: R(15), csll: R(10) });
    expect(s.foraDaReceita).toBe(3);
    expect(s.semValor).toBe(1);
  });
});
