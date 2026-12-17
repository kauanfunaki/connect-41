import { describe, expect, it } from "vitest";
import { avisoDasQuitadas, lerDia, lerFeriasAnteriores, lerSaldosAnteriores, saldoDoFgtsNoDesligamento } from "./historicoAnterior";
import { periodosAquisitivos } from "./periodosDeFerias";
import { avisosDeVencimento } from "./avisos";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const pessoas = [
  { id: "a", nome: "Ana", cpf: "529.982.247-25", admissao: "2019-03-10" },
  { id: "b", nome: "Bia", cpf: "111.444.777-35", admissao: "2024-08-01" },
];
const SALDOS = { decimoAno: 2026, fgtsEm: "2026-11-30", hoje: "2026-12-17" };
const HOJE = d("2026-12-17");
const vencidos = (h?: Parameters<typeof periodosAquisitivos>[4]) => periodosAquisitivos(d("2019-03-10"), HOJE, [], null, h).filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO");

describe("as férias de antes do DP nos períodos aquisitivos (FUN-1274)", () => {
  it("sem histórico, tudo desde a admissão aparece vencido; quitadas até, só o que sobra", () => {
    expect(vencidos()).toHaveLength(7);
    expect(vencidos({ quitadasAte: "2025-03-09", periodos: [] }).map((p) => [p.inicio, p.saldo])).toEqual([["2025-03-10", 30]]);
    // No meio de um período, ele continua em aberto.
    expect(vencidos({ quitadasAte: "2025-03-08", periodos: [] })).toHaveLength(2);
  });

  it("o período gozado em parte fica com o saldo, e soma com as férias gravadas no DP", () => {
    const h = { quitadasAte: "2025-03-09", periodos: [{ inicio: "2025-03-10", fim: "2026-03-09", dias: 15, faltas: 0 }] };
    expect(vencidos(h)).toMatchObject([{ inicio: "2025-03-10", usados: 15, saldo: 15, situacao: "A_GOZAR" }]);
    const gravada = { aquisitivoInicio: "2025-03-10", aquisitivoFim: "2026-03-09", diasGozo: 15, diasAbono: 0, faltas: 0, terco: 0, tercoAbono: 0 };
    expect(periodosAquisitivos(d("2019-03-10"), HOJE, [gravada], null, h).find((p) => p.inicio === "2025-03-10")).toMatchObject({ usados: 30, situacao: "QUITADO" });
  });

  it("as faltas de antes reduzem o direito (CLT art. 130)", () => {
    expect(vencidos({ quitadasAte: "2025-03-09", periodos: [{ inicio: "2025-03-10", fim: "2026-03-09", dias: 0, faltas: 6 }] })).toMatchObject([{ direito: 24, saldo: 24 }]);
  });

  it("o período que recomeça por afastamento manda na contagem (CLT art. 133)", () => {
    const p = periodosAquisitivos(d("2023-01-10"), HOJE, [], null, { quitadasAte: null, periodos: [{ inicio: "2025-08-01", fim: "2026-07-31", dias: 0, faltas: 0 }] });
    expect(p.map((x) => x.inicio)).toEqual(["2023-01-10", "2024-01-10", "2025-08-01", "2026-08-01"]);
  });

  it("um dia de diferença na conta do outro sistema não some com um período inteiro", () => {
    const p = periodosAquisitivos(d("2023-01-10"), HOJE, [], null, { quitadasAte: null, periodos: [{ inicio: "2025-01-09", fim: "2026-01-08", dias: 30, faltas: 0 }] });
    expect(p.map((x) => [x.inicio, x.direito, x.situacao])).toEqual([
      ["2023-01-10", 30, "EM_DOBRO"],
      ["2024-01-10", 30, "EM_DOBRO"],
      ["2025-01-09", 30, "QUITADO"],
      ["2026-01-09", 30, "EM_AQUISICAO"],
    ]);
  });

  it("o aviso de férias em dobro some com o histórico", () => {
    const pessoa = { personId: "a", nome: "Ana", companyId: "c", admissao: "2019-03-10", desligamento: null, tipoContrato: null, dataTermino: null, estagioPrevisaoTermino: null, ferias: [], dependentes: [] };
    const emDobro = (h?: { quitadasAte: string; periodos: [] }) => avisosDeVencimento([{ ...pessoa, historico: h }], "2026-12-17").filter((x) => x.tipo === "FERIAS_EM_DOBRO").length;
    expect(emDobro()).toBe(6);
    expect(emDobro({ quitadasAte: "2026-03-09", periodos: [] })).toBe(0);
  });
});

describe("lerFeriasAnteriores", () => {
  it("lê com cabeçalho, ; ou tabulação, e os dois últimos campos são opcionais", () => {
    const r = lerFeriasAnteriores("CPF;Início;Fim;Gozados\n529.982.247-25;10/03/2024;09/03/2025;30\n52998224725\t2025-03-10\t2026-03-09\t10\t5\t2", pessoas);
    expect(r.erros).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.linhas).toEqual([
      { personId: "a", inicio: "2024-03-10", fim: "2025-03-09", gozados: 30, abonados: 0, faltas: 0 },
      { personId: "a", inicio: "2025-03-10", fim: "2026-03-09", gozados: 10, abonados: 5, faltas: 2 },
    ]);
  });

  it("recusa o que não fecha, com o número da linha", () => {
    const r = lerFeriasAnteriores(
      [
        "000.000.000-00;10/03/2024;09/03/2025;30",
        "529.982.247-25;31/02/2024;09/03/2025;30",
        "529.982.247-25;10/03/2018;09/03/2019;30",
        "529.982.247-25;10/03/2024;09/06/2025;30",
        "529.982.247-25;10/03/2024;09/03/2025;25;10",
        "529.982.247-25;10/03/2025;09/03/2026;0;11",
        "529.982.247-25;10/03/2024",
      ].join("\n"),
      pessoas
    );
    expect(r.linhas).toEqual([]);
    expect(r.erros.map((e) => e.slice(0, 8))).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `Linha ${n}:`));
  });

  it("recusa período repetido ou sobreposto e avisa o que não começa no aniversário da admissão", () => {
    expect(lerFeriasAnteriores("52998224725;10/03/2024;09/03/2025;10\n52998224725;10/03/2024;09/03/2025;10", pessoas).erros[0]).toContain("repetido");
    expect(lerFeriasAnteriores("52998224725;10/03/2024;09/03/2025;10\n52998224725;01/01/2025;31/12/2025;10", pessoas).erros[0]).toContain("se sobrepõe");
    expect(lerFeriasAnteriores("52998224725;01/08/2025;31/07/2026;0", pessoas).avisos[0]).toContain("não começa no aniversário");
  });
});

describe("lerSaldosAnteriores", () => {
  it("o campo em branco fica nulo, e o preenchido entra", () => {
    const r = lerSaldosAnteriores("529.982.247-25;09/03/2025;1.250,00;8.430,15\n111.444.777-35;;;12.004,77", pessoas, SALDOS);
    expect(r).toMatchObject({ erros: [], avisos: [] });
    expect(r.linhas).toEqual([
      { personId: "a", feriasQuitadasAte: "2025-03-09", decimo: { ano: 2026, valor: 1250 }, fgts: { saldo: 8430.15, em: "2026-11-30" } },
      { personId: "b", feriasQuitadasAte: null, decimo: null, fgts: { saldo: 12004.77, em: "2026-11-30" } },
    ]);
  });

  it("recusa data futura, valor ilegível, linha vazia e colaborador repetido", () => {
    for (const l of ["52998224725;10/03/2030", "52998224725;;abc", "52998224725", "52998224725;;10\n52998224725;;20"]) expect(lerSaldosAnteriores(l, pessoas, SALDOS).erros).toHaveLength(1);
  });

  it("avisa quando a data não é o fim de um período", () => {
    expect(avisoDasQuitadas("2025-03-09", "2019-03-10", "2026-12-17")).toBeNull();
    expect(avisoDasQuitadas("2025-12-31", "2019-03-10", "2026-12-17")).toContain("até 09/03/2025");
    expect(avisoDasQuitadas("2019-12-31", "2019-03-10", "2026-12-17")).toContain("nada fica quitado");
  });
});

it("lerDia recusa dia que não existe", () => {
  expect([lerDia("1/2/2025"), lerDia("2025-02-29"), lerDia("31/04/2025"), lerDia("ontem")]).toEqual(["2025-02-01", null, null, null]);
});

it("o saldo do FGTS soma só as folhas com depósito depois do extrato, até o desligamento", () => {
  const folhas = [
    { ano: 2026, mes: 9, fgts: 100 }, // depósito em 20/10: já está no extrato
    { ano: 2026, mes: 10, fgts: 200 }, // 20/11
    { ano: 2026, mes: 11, fgts: 300 }, // 20/12
    { ano: 2027, mes: 1, fgts: 999 }, // depois do desligamento
  ];
  expect(saldoDoFgtsNoDesligamento({ saldo: 5000, em: "2026-10-31" }, folhas, "2026-12-15")).toMatchObject({ valor: 5500 });
  expect(saldoDoFgtsNoDesligamento({ saldo: 5000, em: "2026-12-20" }, folhas, "2026-12-15").valor).toBe(5000);
});
