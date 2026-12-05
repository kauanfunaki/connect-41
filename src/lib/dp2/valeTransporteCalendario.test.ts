// Os dias do vale-transporte contados no calendário (MEL-1106, 04/12/2026):
// os dias úteis do contrato no mês, fora de férias, afastamento e suspensão.
// As contas de cada mês estão no comentário do caso; a última coluna compara
// com a regra anterior (dias úteis × dias de salário ÷ 30, arredondado).

import { describe, expect, it } from "vitest";
import { listaDeDiasUteis } from "./calendario";
import { calcularMes, CONVENCAO_DA_CLT, type EmpresaDoMotor, type VinculoDoMotor } from "./mensal";
import { RUBRICAS_PADRAO, type PapelDaRubrica, type RubricaDoMotor } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";
import { diasUteisDoValeTransporte, pedidoDoValeTransporte, periodoDaSuspensao } from "./valeTransporte";

const contrato = { admissao: "2020-01-01", desligamento: null };

describe("dias úteis do vale-transporte no calendário", () => {
  it("dez/2026, 10 dias de férias de 08 a 17/12: 26 úteis − 9 nas férias = 17 (a proporção também dava 17)", () => {
    // Dezembro de 2026: 31 dias, 4 domingos (6, 13, 20, 27) e o Natal (sexta, 25): 26 úteis de segunda a sábado.
    // De 08 (terça) a 17 (quinta): 10 dias, menos o domingo 13 = 9 úteis.
    expect(listaDeDiasUteis(2026, 12)).toHaveLength(26);
    expect(diasUteisDoValeTransporte({ ano: 2026, mes: 12, ...contrato, semTrabalho: [{ de: "2026-12-08", ate: "2026-12-17" }] })).toBe(17);
  });

  it("nov/2026, férias de 16 a 30/11: 23 úteis − 12 nas férias = 11 (a proporção dava 12)", () => {
    // Novembro de 2026: 30 dias, 5 domingos (1, 8, 15, 22, 29), Finados (segunda, 2) e Consciência Negra (sexta, 20): 23 úteis.
    // De 16 a 30: 15 dias, menos os domingos 22 e 29 e o feriado 20 = 12 úteis.
    // Proporção: 15 dias de férias, 15 de salário: 23 × 15 ÷ 30 = 11,5, que arredondava para 12.
    expect(diasUteisDoValeTransporte({ ano: 2026, mes: 11, ...contrato, semTrabalho: [{ de: "2026-11-16", ate: "2026-11-30" }] })).toBe(11);
  });

  it("fev/2027, sábado como descanso e 3 dias de suspensão de 10 a 12/02: 20 − 3 = 17 (a proporção dava 18)", () => {
    // Fevereiro de 2027: começa na segunda; de segunda a sexta são 20 úteis (carnaval não é feriado nacional).
    // Suspensão de 3 dias a partir de quarta, 10: 10, 11 e 12 (quarta a sexta) = 3 úteis.
    // Proporção: 27 dias de salário: 20 × 27 ÷ 30 = 18.
    const calendario = { sabadoDescanso: true };
    expect(listaDeDiasUteis(2027, 2, [], calendario)).toHaveLength(20);
    expect(periodoDaSuspensao("2027-02-10", 3)).toEqual({ de: "2027-02-10", ate: "2027-02-12" });
    expect(diasUteisDoValeTransporte({ ano: 2027, mes: 2, calendario, ...contrato, semTrabalho: [periodoDaSuspensao("2027-02-10", 3)] })).toBe(17);
  });

  it("mar/2027, afastamento por doença desde 22/03, ainda sem fim: 26 − 8 = 18 (a proporção dava 26)", () => {
    // Março de 2027: 31 dias, 4 domingos (7, 14, 21, 28) e a Sexta-feira Santa (26; Páscoa em 28/03): 26 úteis.
    // De 22 a 31: 10 dias, menos o domingo 28 e o feriado 26 = 8 úteis.
    // Proporção: os 15 primeiros dias são da empresa e não saem do salário, então ficava o mês cheio (26).
    expect(listaDeDiasUteis(2027, 3)).toHaveLength(26);
    expect(diasUteisDoValeTransporte({ ano: 2027, mes: 3, ...contrato, semTrabalho: [{ de: "2027-03-22", ate: null }] })).toBe(8 + 10);
  });

  it("abr/2027, admitido em 15/04: 13 úteis do dia 15 ao fim (a proporção também dava 13)", () => {
    // Abril de 2027: começa na quinta; 4 domingos (4, 11, 18, 25) e Tiradentes (quarta, 21): 25 úteis.
    // De 15 a 30: 16 dias, menos os domingos 18 e 25 e o feriado 21 = 13 úteis.
    expect(diasUteisDoValeTransporte({ ano: 2027, mes: 4, admissao: "2027-04-15", desligamento: null, semTrabalho: [] })).toBe(13);
  });

  it("set/2027, desligado em 10/09 e feriado municipal em 08/09: 7 úteis", () => {
    // Setembro de 2027: começa na quarta; Independência (terça, 7) e o feriado municipal (quarta, 8).
    // Do dia 1 ao 10: quarta 1, quinta 2, sexta 3, sábado 4, segunda 6, quinta 9, sexta 10 = 7 úteis.
    expect(diasUteisDoValeTransporte({ ano: 2027, mes: 9, feriadosLocais: ["2027-09-08"], admissao: "2020-01-01", desligamento: "2027-09-10", semTrabalho: [] })).toBe(7);
  });

  it("férias e afastamento no mesmo mês não contam o dia duas vezes", () => {
    // Janeiro de 2027: começa na sexta; 5 domingos (3, 10, 17, 24, 31) e 1º de janeiro: 25 úteis.
    // Férias de 04 a 13 (9 úteis: 4 a 9 e 11 a 13) e afastamento de 11 a 15 (5 úteis, 3 já nas férias): 25 − 9 − 2 = 14.
    expect(listaDeDiasUteis(2027, 1)).toHaveLength(25);
    expect(
      diasUteisDoValeTransporte({
        ano: 2027,
        mes: 1,
        ...contrato,
        semTrabalho: [
          { de: "2027-01-04", ate: "2027-01-13" },
          { de: "2027-01-11", ate: "2027-01-15" },
        ],
      })
    ).toBe(14);
  });

  it("mês todo de férias: nenhum dia", () => {
    expect(diasUteisDoValeTransporte({ ano: 2027, mes: 7, ...contrato, semTrabalho: [{ de: "2027-07-01", ate: "2027-07-31" }] })).toBe(0);
  });
});

describe("o desconto e o pedido usam os dias do calendário", () => {
  const rubricas = new Map<PapelDaRubrica, RubricaDoMotor>(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel!, r]));
  const tabelas = (() => {
    const r = tabelasDaCompetencia("2026-11");
    if (!r.ok) throw new Error(r.faltam.join(", "));
    return r.tabelas;
  })();
  const empresa: EmpresaDoMotor = { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 };
  const vinculo: VinculoDoMotor = {
    salarioBase: 3000,
    tipoSalario: "MENSAL",
    horasMensais: 220,
    dependentesIrrf: 0,
    filhosSalarioFamilia: 0,
    insalubridade: "NENHUM",
    periculosidade: false,
    valeTransporte: true,
    vtCustoDiario: 2,
    aprendiz: false,
  };
  const novembro = { ano: 2026, mes: 11, admissao: new Date("2020-01-01T00:00:00Z"), desligamento: null, rubricas, tabelas, convencao: CONVENCAO_DA_CLT, empresa, diasUteis: 23, diasDeDescanso: 7, eventos: [] };
  const ferias = { diasDeFerias: 15, diasCorridos: 15, primeiroMes: true, ferias: 1500, terco: 500, abono: 0, tercoAbono: 0, inssRetido: 0, irrfRetido: 0, liquidoPago: 0, periodo: "16/11 a 30/11", de: "2026-11-16", ate: "2026-11-30" };

  it("nov/2026 com férias de 16 a 30: desconta 11 dias × R$ 2,00 = R$ 22,00, e o pedido é o mesmo", () => {
    const c = calcularMes({ ...novembro, vinculo, ferias: [ferias], diasUteisDoVt: 11 });
    const vt = c.itens.find((i) => i.papel === "VALE_TRANSPORTE");
    expect(vt).toMatchObject({ valor: 22, diasUteis: 11, referencia: "11 dias" });
    expect(vt!.memoria).toContain("× 11 dias úteis");
    expect(pedidoDoValeTransporte({ custoDiario: 2, diasUteisDoMes: 23, itens: c.itens })).toEqual({ dias: 11, compra: 22, desconto: 22, custoDaEmpresa: 0 });
  });

  it("sem os dias do calendário (simulador, catálogo), continua a proporção: 23 × 15 ÷ 30 → 12 dias, R$ 24,00", () => {
    const c = calcularMes({ ...novembro, vinculo, ferias: [ferias] });
    expect(c.itens.find((i) => i.papel === "VALE_TRANSPORTE")).toMatchObject({ valor: 24, diasUteis: 12 });
  });

  it("o teto de 6% continua: salário de R$ 1.000,00 no mês de 11 dias e custo de R$ 10,00 → desconto de 6% sobre o salário do mês", () => {
    // Salário do mês com 15 dias de férias: 1.000 × 15/30 = 500,00; 6% = 30,00; custo 10 × 11 = 110,00.
    const c = calcularMes({ ...novembro, vinculo: { ...vinculo, salarioBase: 1000, vtCustoDiario: 10 }, ferias: [ferias], diasUteisDoVt: 11 });
    expect(c.itens.find((i) => i.papel === "VALE_TRANSPORTE")).toMatchObject({ valor: 30, diasUteis: 11 });
    expect(pedidoDoValeTransporte({ custoDiario: 10, diasUteisDoMes: 23, itens: c.itens })).toEqual({ dias: 11, compra: 110, desconto: 30, custoDaEmpresa: 80 });
  });
});
