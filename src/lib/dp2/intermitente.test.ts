import { describe, expect, it } from "vitest";
import { convocacoesDoMes, diasDoPeriodo, lerConvocacao, pagamentoDaConvocacao, prazoDaResposta, totalDoMes } from "./intermitente";
import { calcularMesDaCategoria } from "./semVinculo";
import { CONVENCAO_DA_CLT, type VinculoDoMotor } from "./mensal";
import { RUBRICAS_PADRAO, type PapelDaRubrica } from "./rubricas";
import { tabelasDaCompetencia } from "./tabelas";
import { calcularRescisaoDoDp2 } from "./rescisao";

const VINCULO: VinculoDoMotor = { salarioBase: 20, tipoSalario: "HORISTA", horasMensais: 220, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false, categoria: "111" };

describe("contrato intermitente (funcionalidade-759)", () => {
  it("convocação: 3 dias de antecedência, período de até um mês e horas", () => {
    expect(lerConvocacao({ convocadaEm: "2027-06-01", inicio: "2027-06-04", fim: "2027-06-10", horas: "40", descricao: " Evento " })).toEqual({
      ok: true,
      convocacao: { convocadaEm: "2027-06-01", inicio: "2027-06-04", fim: "2027-06-10", horas: 40, descricao: "Evento" },
    });
    expect(lerConvocacao({ convocadaEm: "2027-06-02", inicio: "2027-06-04", fim: "2027-06-10", horas: "40", descricao: "" })).toMatchObject({ ok: false, erro: expect.stringMatching(/3 dias/) });
    expect(lerConvocacao({ convocadaEm: "2027-05-01", inicio: "2027-06-04", fim: "2027-07-04", horas: "40", descricao: "" })).toMatchObject({ ok: false, erro: expect.stringMatching(/um mês/) });
    expect(lerConvocacao({ convocadaEm: "2027-05-01", inicio: "2027-06-04", fim: "2027-06-03", horas: "40", descricao: "" })).toMatchObject({ ok: false });
    expect(lerConvocacao({ convocadaEm: "2027-05-01", inicio: "2027-06-04", fim: "2027-06-05", horas: "0", descricao: "" })).toMatchObject({ ok: false });
  });

  it("prazo da resposta: 1 dia útil, pulando domingo e feriado", () => {
    expect(prazoDaResposta("2027-06-01")).toBe("2027-06-02");
    // Sábado 05/06/2027 → domingo pula → segunda 07/06.
    expect(prazoDaResposta("2027-06-05")).toBe("2027-06-07");
    // 06/09/2027 (segunda) → 07/09 feriado → 08/09.
    expect(prazoDaResposta("2027-09-06")).toBe("2027-09-08");
  });

  it("DSR pelos domingos e feriados do período; férias + 1/3 e 13º de 1/12", () => {
    // 04/06/2027 (sexta) a 10/06/2027 (quinta): 6 úteis e 1 domingo.
    expect(diasDoPeriodo("2027-06-04", "2027-06-10")).toEqual({ uteis: 6, descanso: 1 });
    const p = pagamentoDaConvocacao(20, { inicio: "2027-06-04", fim: "2027-06-10", horas: 40 });
    // 40 × 20 = 800; DSR 800 ÷ 6 × 1 = 133,33; base 933,33; férias 77,78; 1/3 25,93; 13º 77,78.
    expect(p).toMatchObject({ remuneracao: 800, dsr: 133.33, ferias: 77.78, terco: 25.93, decimo: 77.78 });
    expect(p.memoria).toContain("40 h × 20,00 = 800,00");
    const t = totalDoMes(20, [
      { inicio: "2027-06-04", fim: "2027-06-10", horas: 40 },
      { inicio: "2027-06-21", fim: "2027-06-22", horas: 16 },
    ]);
    expect(t.remuneracao).toBe(1120);
    expect(t.memorias).toHaveLength(2);
  });

  it("só as aceitas que terminam no mês entram na folha", () => {
    const lista = [
      { fim: "2027-06-10", situacao: "ACEITA" },
      { fim: "2027-06-20", situacao: "RECUSADA" },
      { fim: "2027-07-02", situacao: "ACEITA" },
      { fim: "2027-06-30", situacao: "AGUARDANDO" },
    ];
    expect(convocacoesDoMes(lista, 2027, 6)).toEqual([{ fim: "2027-06-10", situacao: "ACEITA" }]);
  });

  it("a folha do mês paga a convocação, com o 13º tributado à parte e sem provisões", () => {
    const t = tabelasDaCompetencia("2027-06");
    if (!t.ok) throw new Error("tabelas");
    const porPapel = new Map(RUBRICAS_PADRAO.filter((r) => r.papel).map((r) => [r.papel as PapelDaRubrica, r]));
    const c = calcularMesDaCategoria({
      ano: 2027,
      mes: 6,
      admissao: new Date("2027-01-10T00:00:00Z"),
      desligamento: null,
      vinculo: VINCULO,
      eventos: [],
      rubricas: porPapel,
      tabelas: t.tabelas,
      convencao: CONVENCAO_DA_CLT,
      empresa: { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 },
      diasUteis: 22,
      diasDeDescanso: 8,
      convocacoes: [{ inicio: "2027-06-04", fim: "2027-06-10", horas: 40 }],
    });
    const de = (p: string) => c.itens.find((i) => i.papel === p);
    expect(de("SALARIO")).toMatchObject({ valor: 800, referencia: "40 h" });
    expect(de("SALARIO")!.memoria).toContain("04/06/2027 a 10/06/2027");
    expect(de("DSR")).toMatchObject({ valor: 133.33 });
    expect(de("FERIAS_INTERMITENTE")).toMatchObject({ valor: 77.78 });
    expect(de("TERCO_INTERMITENTE")).toMatchObject({ valor: 25.93 });
    expect(de("DECIMO_INTERMITENTE")).toMatchObject({ valor: 77.78 });
    // O INSS do mês é sobre salário + DSR + férias + 1/3 (1.037,04); o do 13º, à parte.
    expect(c.baseInss).toBe(1037.04);
    expect(de("INSS_DECIMO")).toBeDefined();
    // FGTS sobre tudo, inclusive o 13º.
    expect(c.baseFgts).toBe(1114.82);
    expect(c.provisoes.total).toBe(0);
    // A hora extra usa o valor da hora do contrato (800 ÷ 40 h = 20,00).
    const comHe = calcularMesDaCategoria({ ano: 2027, mes: 6, admissao: null, desligamento: null, vinculo: VINCULO, eventos: [{ rubrica: porPapel.get("HE50")!, quantidade: 2, valor: null }], rubricas: porPapel, tabelas: t.tabelas, convencao: CONVENCAO_DA_CLT, empresa: { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 }, diasUteis: 22, diasDeDescanso: 8, convocacoes: [{ inicio: "2027-06-04", fim: "2027-06-10", horas: 40 }] });
    expect(comHe.itens.find((i) => i.papel === "HE50")).toMatchObject({ valor: 60 });
    expect(c.liquido).toBe(Math.round((c.proventos - c.descontos) * 100) / 100);

    // Sem convocação no mês: nada a pagar, com aviso.
    const vazio = calcularMesDaCategoria({ ...{ ano: 2027, mes: 6, admissao: null, desligamento: null, vinculo: VINCULO, eventos: [], rubricas: porPapel, tabelas: t.tabelas, convencao: CONVENCAO_DA_CLT, empresa: { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 }, diasUteis: 22, diasDeDescanso: 8 } });
    expect(vazio.proventos).toBe(0);
    expect(vazio.alertas.join(" ")).toContain("sem convocação");
  });

  it("rescisão do intermitente: aviso e multa pela média; saldo, 13º e férias já pagos", () => {
    const t = tabelasDaCompetencia("2027-06");
    if (!t.ok) throw new Error("tabelas");
    const c = calcularRescisaoDoDp2({
      motivo: "DISPENSA_SEM_JUSTA_CAUSA",
      admissao: new Date("2026-01-10T00:00:00Z"),
      desligamento: new Date("2027-06-20T00:00:00Z"),
      avisoIndenizado: true,
      avisoDispensado: false,
      vinculo: VINCULO,
      mediaVariaveis: 500,
      periodosVencidos: 1,
      faltas: 0,
      saldoFgts: 1000,
      decimoAdiantado: 0,
      tabelas: t.tabelas,
      mediaDoIntermitente: { valor: 1500, meses: 6 },
    });
    const linha = (k: string) => c.linhas.find((l) => l.chave === k)!;
    for (const k of ["saldo_salario", "decimo_terceiro", "ferias_proporcionais", "terco_constitucional"]) expect(linha(k)).toMatchObject({ valor: 0, motivo: expect.stringContaining("convocação") });
    // Aviso de 33 dias (1 ano completo) sobre a média de 1.500,00.
    expect(linha("aviso_previo").valor).toBe(1650);
    expect(c.alertas.join(" ")).toContain("média de");
  });
});
