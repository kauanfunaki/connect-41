import { describe, expect, it } from "vitest";
import { adiantamentoDoDecimoNasFerias } from "./decimoNasFerias";
import { calcularDecimo } from "./decimo";
import { inteiroPorExtenso, reaisPorExtenso } from "./extenso";
import { calcularFerias, comecaPertoDoDescanso, LINHA_DO_DECIMO_NAS_FERIAS } from "./ferias";
import { avisosDasColetivas, linhaDoGrupo, periodoNoGrupo, recusaDoGrupo } from "./feriasEmGrupo";
import { calcularMes, CONVENCAO_DA_CLT, type EmpresaDoMotor, type VinculoDoMotor } from "./mensal";
import { diasProporcionais, feriasNoMes, periodosAquisitivos, ultimoInicioSemDobra } from "./periodosDeFerias";
import { RUBRICAS_PADRAO, type PapelDaRubrica, type RubricaDoMotor } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const tabelas = (c: string) => {
  const r = tabelasDaCompetencia(c);
  if (!r.ok) throw new Error(r.faltam.join(", "));
  return r.tabelas;
};
const vinculo: VinculoDoMotor = { salarioBase: 3000, tipoSalario: "MENSAL", horasMensais: 220, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false };
const empresa: EmpresaDoMotor = { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 };
const rubricas = new Map<PapelDaRubrica, RubricaDoMotor>(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel!, r]));

describe("1ª parcela do 13º junto das férias (Lei 4.749/1965, art. 2º)", () => {
  it("quem está na empresa desde antes do ano recebe metade da remuneração, seja qual for o mês", () => {
    const r = adiantamentoDoDecimoNasFerias({ admissao: d("2020-03-10"), pagamento: d("2026-03-06"), remuneracao: 3000, jaPago: 0 });
    expect(r).toMatchObject({ ok: true, valor: 1500, avos: null });
  });
  it("admitido no ano: metade de 1/12 por mês de serviço ou fração de 15 dias (Decreto 10.854/2021, art. 78, § 4º)", () => {
    // 10/02 a 04/09/2026: fev (19 dias), mar, abr, mai, jun, jul, ago = 7; setembro tem 4 dias.
    // 3.000 × 7/12 ÷ 2 = 875,00
    expect(adiantamentoDoDecimoNasFerias({ admissao: d("2026-02-10"), pagamento: d("2026-09-04"), remuneracao: 3000, jaPago: 0 })).toMatchObject({ ok: true, valor: 875, avos: 7 });
    expect(adiantamentoDoDecimoNasFerias({ admissao: d("2026-09-01"), pagamento: d("2026-09-10"), remuneracao: 3000, jaPago: 0 }).ok).toBe(false);
  });
  it("só de fevereiro a novembro, e de uma só vez", () => {
    const base = { admissao: d("2020-03-10"), remuneracao: 3000, jaPago: 0 };
    expect(adiantamentoDoDecimoNasFerias({ ...base, pagamento: d("2026-01-30") }).ok).toBe(false);
    expect(adiantamentoDoDecimoNasFerias({ ...base, pagamento: d("2026-12-01") }).ok).toBe(false);
    expect(adiantamentoDoDecimoNasFerias({ ...base, pagamento: d("2026-11-30") }).ok).toBe(true);
    expect(adiantamentoDoDecimoNasFerias({ ...base, pagamento: d("2026-06-01"), jaPago: 1500 }).ok).toBe(false);
  });

  const entrada = { inicio: d("2026-07-06"), diasDeGozo: 30, diasDeAbono: 0, faltas: 0, vinculo, mediaVariaveis: 0, tabelas: tabelas("2026-07") };
  it("entra no recibo sem mexer no INSS e no IRRF das férias, e soma no FGTS", () => {
    const sem = calcularFerias(entrada);
    const com = calcularFerias({ ...entrada, decimo: { valor: 1500, memoria: "metade" } });
    if (!sem.ok || !com.ok) throw new Error("recibo");
    expect(com.inss.valor).toBe(sem.inss.valor);
    expect(com.irrf.valor).toBe(sem.irrf.valor);
    expect(com.liquido).toBeCloseTo(sem.liquido + 1500, 2);
    // FGTS: (3.000 + 1.000 de 1/3 + 1.500) × 8% = 440,00
    expect(com.fgts).toBe(440);
    expect(com.linhas.find((l) => l.nome === LINHA_DO_DECIMO_NAS_FERIAS)?.valor).toBe(1500);
  });

  it("a folha do mês lança a parcela só no FGTS e desconta o que o recibo pagou", () => {
    const parte = feriasNoMes({ inicioGozo: d("2026-06-01"), diasGozo: 30, ferias: 3000, terco: 1000, abono: 0, tercoAbono: 0, inss: 386.12, irrf: 0, decimo: 1500 }, 2026, 6)!;
    expect(parte.decimo).toBe(1500);
    expect(parte.liquidoPago).toBe(5113.88); // 3.000 + 1.000 + 1.500 − 386,12
    const semDecimo = { ...parte, decimo: undefined, liquidoPago: 3613.88 };
    const mes = (ferias: typeof parte) => calcularMes({ ano: 2026, mes: 6, admissao: d("2020-01-01"), desligamento: null, vinculo, eventos: [], rubricas, tabelas: tabelas("2026-06"), convencao: CONVENCAO_DA_CLT, empresa, diasUteis: 21, diasDeDescanso: 9, ferias: [ferias] });
    const com = mes(parte);
    const sem = mes(semDecimo as typeof parte);
    expect(com.inss.valor).toBe(sem.inss.valor);
    expect(com.irrf.valor).toBe(sem.irrf.valor);
    expect(com.liquido).toBeCloseTo(sem.liquido, 2);
    expect(com.fgts).toBeCloseTo(sem.fgts + 120, 2); // 1.500 × 8%
    expect(com.itens.find((i) => i.papel === "DECIMO_PRIMEIRA")).toMatchObject({ valor: 1500, incideInss: false, incideFgts: true, incideIrrf: false });
  });

  it("no segundo mês do gozo a parcela não volta", () => {
    const g = { inicioGozo: d("2026-06-20"), diasGozo: 20, ferias: 2000, terco: 666.67, abono: 0, tercoAbono: 0, inss: 200, irrf: 0, decimo: 1500 };
    expect(feriasNoMes(g, 2026, 6)!.decimo).toBe(1500);
    expect(feriasNoMes(g, 2026, 7)!.decimo).toBeUndefined();
  });

  it("a 2ª parcela abate o que foi pago nas férias", () => {
    const r = calcularDecimo({ parcela: 2, ano: 2026, mesDoPagamento: 12, admissao: d("2020-01-01"), desligamento: null, vinculo, mediaVariaveis: 0, primeiraParcelaPaga: 1500, rubricas, tabelas: tabelas("2026-12") });
    expect(r.integral).toBe(3000);
    expect(r.baseFgts).toBe(1500);
    expect(r.itens.find((i) => i.papel === "DECIMO_ADIANTADO")?.valor).toBe(1500);
  });
});

describe("início das férias (CLT art. 134, § 3º)", () => {
  it("sexta e sábado, e os dois dias antes de um feriado", () => {
    expect(comecaPertoDoDescanso(d("2026-07-03"))).toBe(true); // sexta
    expect(comecaPertoDoDescanso(d("2026-07-06"))).toBe(false); // segunda
    expect(comecaPertoDoDescanso(d("2026-09-07"))).toBe(false); // o próprio feriado, uma segunda
    expect(comecaPertoDoDescanso(d("2026-12-23"))).toBe(true); // quarta, dois dias antes do Natal
    expect(comecaPertoDoDescanso(d("2026-12-22"))).toBe(false);
  });
});

describe("férias coletivas (CLT arts. 139 a 141)", () => {
  it("mínimo de 10 dias nas coletivas e de 5 nas individuais", () => {
    expect(recusaDoGrupo({ tipo: "COLETIVAS", inicio: "2026-12-21", dias: 9 })).toMatch(/10 dias/);
    expect(recusaDoGrupo({ tipo: "COLETIVAS", inicio: "2026-12-21", dias: 10 })).toBeNull();
    expect(recusaDoGrupo({ tipo: "GRUPO", inicio: "2026-12-21", dias: 4 })).toMatch(/5 dias/);
  });
  it("avisa do prazo de 15 dias da comunicação e do terceiro período no ano", () => {
    expect(avisosDasColetivas({ inicio: "2026-12-21", hoje: "2026-12-01", iniciosNoAno: [] })[0]).toContain("até 06/12/2026");
    expect(avisosDasColetivas({ inicio: "2026-12-21", hoje: "2026-12-07", iniciosNoAno: [] })[0]).toContain("deviam ter saído");
    expect(avisosDasColetivas({ inicio: "2026-12-21", hoje: "2026-12-01", iniciosNoAno: ["2026-03-02", "2026-07-06"] })).toHaveLength(2);
  });

  it("dias proporcionais: 1/12 por mês, com a fração de dia a favor do empregado", () => {
    expect(diasProporcionais(8)).toBe(20);
    expect(diasProporcionais(7)).toBe(18); // 17,5
    expect(diasProporcionais(6, 10)).toBe(12); // 24 dias pelas faltas × 6/12
    expect(diasProporcionais(0)).toBe(0);
  });

  // Admissão em 20/04/2026, coletivas de 15 dias em 21/12/2026: 8 meses completos até 19/12 = 8/12 = 20 dias.
  const admissao = d("2026-04-20");
  const inicio = "2026-12-21";
  const alvoDe = (adm: Date, ferias: Parameters<typeof periodosAquisitivos>[2] = []) => periodoNoGrupo({ tipo: "COLETIVAS", inicio, admissao: adm, periodos: periodosAquisitivos(adm, d(inicio), ferias) });

  it("menos de 12 meses: proporcionais até a véspera, e o saldo fica no período cortado", () => {
    const alvo = alvoDe(admissao);
    if ("motivo" in alvo) throw new Error(alvo.motivo);
    expect(alvo).toMatchObject({ tipo: "PROPORCIONAL", fim: "2026-12-20" });
    const linha = linhaDoGrupo({ tipo: "COLETIVAS", inicio, dias: 15, alvo, faltas: 0 });
    expect(linha).toMatchObject({ dias: 15, saldoDepois: 5, diasComoSalario: 0, proporcional: { dias: 20 } });
  });
  it("menos de 12 meses e direito menor que as coletivas: o resto é salário, não férias", () => {
    const alvo = alvoDe(d("2026-09-21")); // 3 meses = 7,5 → 8 dias
    if ("motivo" in alvo) throw new Error(alvo.motivo);
    expect(linhaDoGrupo({ tipo: "COLETIVAS", inicio, dias: 15, alvo, faltas: 0 })).toMatchObject({ dias: 8, saldoDepois: 0, diasComoSalario: 7 });
  });
  it("depois das coletivas, o período novo começa no primeiro dia do gozo (art. 140)", () => {
    const gravada = { aquisitivoInicio: "2026-04-20", aquisitivoFim: "2026-12-20", diasGozo: 15, diasAbono: 0, faltas: 0, terco: 0, tercoAbono: 0 };
    const p = periodosAquisitivos(admissao, d("2028-01-10"), [gravada]);
    expect(p[0]).toMatchObject({ inicio: "2026-04-20", fim: "2026-12-20", direito: 20, usados: 15, saldo: 5, concessivoFim: "2027-12-20", situacao: "EM_DOBRO" });
    expect(p[1]).toMatchObject({ inicio: "2026-12-21", fim: "2027-12-20", direito: 30, saldo: 30, concessivoFim: "2028-12-20", situacao: "A_GOZAR" });
    expect(p[2]).toMatchObject({ inicio: "2027-12-21", situacao: "EM_AQUISICAO" });
  });
  it("sem o corte, os períodos seguem a admissão como antes", () => {
    const inteira = { aquisitivoInicio: "2024-04-20", aquisitivoFim: "2025-04-19", diasGozo: 30, diasAbono: 0, faltas: 0, terco: 0, tercoAbono: 0 };
    expect(periodosAquisitivos(d("2024-04-20"), d("2026-12-21"), [inteira]).map((p) => [p.inicio, p.situacao])).toEqual([["2024-04-20", "QUITADO"], ["2025-04-20", "A_GOZAR"], ["2026-04-20", "EM_AQUISICAO"]]);
  });
  it("período completo entra primeiro; sem ele e com mais de 12 meses, fica de fora", () => {
    const completo = alvoDe(d("2025-01-10"));
    expect(completo).toMatchObject({ tipo: "COMPLETO", fim: "2026-01-09" });
    const jaGozou = { aquisitivoInicio: "2025-01-10", aquisitivoFim: "2026-01-09", diasGozo: 30, diasAbono: 0, faltas: 0, terco: 0, tercoAbono: 0 };
    expect(alvoDe(d("2025-01-10"), [jaGozou])).toHaveProperty("motivo");
  });
  it("gozo que passa do concessivo e período em dobro ficam de fora", () => {
    const alvo = alvoDe(d("2025-01-01")); // concessivo até 31/12/2026; gozo de 21/12 a 04/01
    if ("motivo" in alvo) throw new Error(alvo.motivo);
    expect(linhaDoGrupo({ tipo: "COLETIVAS", inicio, dias: 15, alvo, faltas: 0 })).toHaveProperty("motivo");
    expect(linhaDoGrupo({ tipo: "COLETIVAS", inicio, dias: 11, alvo, faltas: 0 })).toMatchObject({ dias: 11 });
    // Admissão em 01/01/2024: o 1º período (concessivo até 31/12/2025) está em dobro, e o 2º ainda serve, com aviso.
    const comAtraso = alvoDe(d("2024-01-01"));
    expect(comAtraso).toMatchObject({ tipo: "COMPLETO", periodo: { inicio: "2025-01-01" } });
    expect((comAtraso as { aviso: string }).aviso).toContain("01/01/2024");
    const segundoGozado = { aquisitivoInicio: "2025-01-01", aquisitivoFim: "2025-12-31", diasGozo: 30, diasAbono: 0, faltas: 0, terco: 0, tercoAbono: 0 };
    expect(alvoDe(d("2024-01-01"), [segundoGozado])).toHaveProperty("motivo");
  });
  it("o recibo das proporcionais paga os dias e aceita menos de 5", () => {
    const r = calcularFerias({ inicio: d(inicio), diasDeGozo: 3, diasDeAbono: 0, faltas: 0, vinculo, mediaVariaveis: 0, tabelas: tabelas("2026-12"), direitoProporcional: { dias: 3, memoria: "1/12" } });
    if (!r.ok) throw new Error(r.erro);
    expect(r.linhas[0].valor).toBe(300); // 3.000 ÷ 30 × 3
    expect(r.direito).toBe(3);
  });
});

it("o último dia para começar sem dobra deixa o gozo terminar no fim do concessivo", () => {
  expect(ultimoInicioSemDobra({ concessivoFim: "2026-12-31", saldo: 30 })).toBe("2026-12-02");
  expect(ultimoInicioSemDobra({ concessivoFim: "2026-12-31", saldo: 1 })).toBe("2026-12-31");
});

it("valores por extenso", () => {
  expect(reaisPorExtenso(1234.5)).toBe("mil duzentos e trinta e quatro reais e cinquenta centavos");
  expect(reaisPorExtenso(1200)).toBe("mil e duzentos reais");
  expect(reaisPorExtenso(1)).toBe("um real");
  expect(reaisPorExtenso(0.01)).toBe("um centavo");
  expect(reaisPorExtenso(100)).toBe("cem reais");
  expect(reaisPorExtenso(2_000_000)).toBe("dois milhões de reais");
  expect(reaisPorExtenso(21_016.07)).toBe("vinte e um mil e dezesseis reais e sete centavos");
  expect(inteiroPorExtenso(999_999)).toBe("novecentos e noventa e nove mil novecentos e noventa e nove");
});
