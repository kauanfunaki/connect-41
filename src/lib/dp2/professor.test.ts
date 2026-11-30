import { describe, expect, it } from "vitest";
import { calcularDecimo } from "./decimo";
import { salarioDoProfessor, salarioMensalCheio, type VinculoDoMotor } from "./mensal";
import { nivelServeAoContrato, salarioDaFaixa } from "./niveis";
import { aulasNoMes, decimoDasResilicoes, horaAulaDoPiso, lerHoraAtividade, lerReajusteDaHoraAula, lerResilicao, preverReajusteDaHoraAula, verbasDaResilicao } from "./professor";
import { preverReajuste } from "./reajuste";
import { RUBRICAS_PADRAO, type PapelDaRubrica } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";

const PROFESSOR: VinculoDoMotor = { salarioBase: 30, tipoSalario: "HORA_AULA", aulasSemanais: 20, horasMensais: 90, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false };

describe("professores (funcionalidade-773)", () => {
  it("hora-atividade: % do mês das aulas, com o DSR de 1/6 sobre aulas + hora-atividade", () => {
    // 20 × 4,5 × 30 = 2.700; 5% = 135; DSR (2.700 + 135) ÷ 6 = 472,50; total 3.307,50.
    expect(salarioDoProfessor(30, 20, 5)).toEqual({ aulas: 20, base: 2700, horaAtividade: 135, dsr: 472.5, total: 3307.5 });
    expect(salarioMensalCheio({ ...PROFESSOR, horaAtividade: 5 })).toBe(3307.5);
    expect(lerHoraAtividade("5,5")).toEqual({ ok: true, valor: 5.5 });
    expect(lerHoraAtividade("")).toEqual({ ok: true, valor: null });
    expect(lerHoraAtividade("60")).toMatchObject({ ok: false });
  });

  it("reajuste da hora-aula: percentual ou valor novo, só quem muda", () => {
    expect(lerReajusteDaHoraAula({ percentual: "", novoValor: "", data: "2027-03-01", motivo: "" })).toMatchObject({ ok: false });
    expect(lerReajusteDaHoraAula({ percentual: "5", novoValor: "32", data: "2027-03-01", motivo: "" })).toMatchObject({ ok: false });
    const lido = lerReajusteDaHoraAula({ percentual: "10", novoValor: "", data: "2027-03-01", motivo: "" });
    expect(lido).toMatchObject({ ok: true, reajuste: { percentual: 10, novoValor: null, motivo: "Reajuste da hora-aula" } });
    const professores = [
      { personId: "a", nome: "Ana", valor: 30, aulas: 20, horaAtividade: 0 },
      { personId: "b", nome: "Bia", valor: 33, aulas: 10, horaAtividade: 0 },
    ];
    expect(preverReajusteDaHoraAula(professores, { percentual: 10, novoValor: null })).toEqual([
      { personId: "a", nome: "Ana", antes: 30, depois: 33, mesAntes: 3150, mesDepois: 3465 },
      { personId: "b", nome: "Bia", antes: 33, depois: 36.3, mesAntes: 1732.5, mesDepois: 1905.75 },
    ]);
    // Valor novo: quem já tem 33 não muda.
    expect(preverReajusteDaHoraAula(professores, { percentual: null, novoValor: 33 }).map((x) => x.nome)).toEqual(["Ana"]);
  });

  it("reajuste coletivo com piso: a aula do professor sobe até o mês dar o piso", () => {
    // 10 aulas × 4,5 × 7/6 = 52,5 → piso 2.000 ÷ 52,5 = 38,0952… → 38,10.
    expect(horaAulaDoPiso(2000, 10)).toBe(38.1);
    const [p] = preverReajuste([{ personId: "a", nome: "Ana", salarioBase: 30, tipoSalario: "HORA_AULA", horasMensais: 90, aulasSemanais: 10 }], { percentual: 0, piso: 2000 });
    expect(p).toMatchObject({ antes: 30, depois: 38.1, pelo: "PISO" });
    expect(salarioDoProfessor(38.1, 10).total).toBeGreaterThanOrEqual(2000);
  });

  it("grade de professor: o valor da faixa é a hora-aula e só serve ao professor", () => {
    expect(salarioDaFaixa({ classe: "P", referencia: "1", meses: 0, valor: 42 }, { tipoSalario: "HORA_AULA", horasMensais: 90 })).toBe(42);
    expect(nivelServeAoContrato({ horaAula: true }, "HORA_AULA")).toBe(true);
    expect(nivelServeAoContrato({ horaAula: true }, "MENSAL")).toBe(false);
    expect(nivelServeAoContrato({ horaAula: false }, "HORA_AULA")).toBe(false);
  });

  it("lê a resilição: 1º dia do mês, e reduz sem zerar", () => {
    expect(lerResilicao({ data: "2027-02-15", aulasDepois: "10", motivo: "", avisoPrevio: false }, 20)).toMatchObject({ ok: false, erro: expect.stringMatching(/1º dia/) });
    expect(lerResilicao({ data: "2027-02-01", aulasDepois: "0", motivo: "", avisoPrevio: false }, 20)).toMatchObject({ ok: false, erro: expect.stringMatching(/rescisão/) });
    expect(lerResilicao({ data: "2027-02-01", aulasDepois: "20", motivo: "", avisoPrevio: false }, 20)).toMatchObject({ ok: false });
    expect(lerResilicao({ data: "2027-02-01", aulasDepois: "12", motivo: " Redução de turmas ", avisoPrevio: true }, 20)).toEqual({
      ok: true,
      resilicao: { data: "2027-02-01", aulasDepois: 12, motivo: "Redução de turmas", avisoPrevio: true },
    });
  });

  it("verbas da parte reduzida: aviso, férias vencidas e proporcionais com 1/3, e o 13º do ano", () => {
    // Admitido em 10/03/2024; redução de 20 para 12 aulas em 01/08/2027.
    // Parte reduzida: 8 × 4,5 × 30 = 1.080 + DSR 180 = 1.260,00 por mês.
    const v = verbasDaResilicao({
      valorHoraAula: 30,
      horaAtividade: 0,
      aulasAntes: 20,
      aulasDepois: 12,
      admissao: "2024-03-10",
      data: "2027-08-01",
      periodos: [
        { inicio: "2026-03-10", situacao: "A_GOZAR", saldo: 30 },
        { inicio: "2027-03-10", situacao: "EM_AQUISICAO", saldo: 0 },
      ],
      avisoPrevio: true,
    });
    expect(v.aulasReduzidas).toBe(8);
    expect(v.parteMensal).toBe(1260);
    // 3 anos completos: 30 + 9 = 39 dias × 1.260 ÷ 30 = 1.638.
    expect(v.aviso).toEqual({ dias: 39, valor: 1638 });
    expect(v.feriasVencidas).toEqual({ dias: 30, valor: 1260, terco: 420 });
    // De 10/03 a 31/07: abril a julho inteiros + 22 dias de março = 5 avos.
    expect(v.feriasProporcionais).toEqual({ avos: 5, valor: 525, terco: 175 });
    // 13º de janeiro a julho: 7/12 × 1.260 = 735.
    expect(v.decimo).toEqual({ avos: 7, valor: 735 });
    expect(v.naFolha).toBe(1638 + 1260 + 420 + 525 + 175);
    expect(v.memoria[0]).toContain("20 → 12 aulas/semana");

    // Sem aviso, e em 1º de janeiro o 13º do ano anterior já foi pago com as aulas cheias.
    const jan = verbasDaResilicao({ valorHoraAula: 30, horaAtividade: 0, aulasAntes: 20, aulasDepois: 12, admissao: "2024-03-10", data: "2028-01-01", periodos: [], avisoPrevio: false });
    expect(jan.aviso).toBeNull();
    expect(jan.decimo).toEqual({ avos: 0, valor: 0 });
  });

  it("as aulas de cada mês: antes da resilição, as de antes; depois, as do contrato", () => {
    const resilicoes = [{ data: "2027-08-01", aulasAntes: 20, decimoValor: 735 }];
    expect(aulasNoMes(resilicoes, 2027, 7, 12)).toBe(20);
    expect(aulasNoMes(resilicoes, 2027, 8, 12)).toBe(12);
    expect(aulasNoMes([...resilicoes, { data: "2027-10-01", aulasAntes: 12, decimoValor: 0 }], 2027, 9, 8)).toBe(12);
    expect(aulasNoMes([], 2027, 7, 12)).toBe(12);
  });

  it("o 13º da parte reduzida soma ao 13º do ano", () => {
    const resilicoes = [{ data: "2027-08-01", aulasAntes: 20, decimoValor: 735 }];
    const extra = decimoDasResilicoes(resilicoes, 2027);
    expect(extra.valor).toBe(735);
    expect(extra.memoria).toContain("01/08/2027");
    expect(decimoDasResilicoes(resilicoes, 2028)).toEqual({ valor: 0, memoria: null });
    const t = tabelasDaCompetencia("2027-12");
    if (!t.ok) throw new Error("tabelas");
    const porPapel = new Map(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel as PapelDaRubrica, r]));
    const entrada = {
      parcela: 2 as const,
      ano: 2027,
      mesDoPagamento: 12,
      admissao: new Date("2024-03-10T00:00:00Z"),
      desligamento: null,
      vinculo: { ...PROFESSOR, aulasSemanais: 12 },
      mediaVariaveis: 0,
      primeiraParcelaPaga: 0,
      rubricas: porPapel,
      tabelas: t.tabelas,
    };
    const sem = calcularDecimo(entrada);
    const com = calcularDecimo({ ...entrada, resilicao: extra });
    // 12 aulas: 1.890 × 12/12 = 1.890; com a parte reduzida, + 735.
    expect(sem.integral).toBe(1890);
    expect(com.integral).toBe(2625);
    expect(com.itens.find((i) => i.papel === "DECIMO_SEGUNDA")!.memoria).toContain("735,00 das aulas reduzidas");
  });
});
