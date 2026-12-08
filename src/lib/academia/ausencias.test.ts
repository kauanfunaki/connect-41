import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_DIAS_POR_AUSENCIA,
  ausenciasDosRegistros,
  diasDasAusencias,
  periodoDaFolgaDaEscala,
  periodoDasFerias,
  periodoDasFeriasDoDp2,
  periodoDoAfastamento,
  type RegistrosDeAusencia,
} from "./ausencias";
import { SEM_FATOS, codigosQueTem } from "./conquistas";
import { quadroDaSequencia, sequenciaDeDias } from "./sequencia";

const d = (iso: string) => new Date(iso);
const HOJE = "2026-12-07";

describe("periodoDasFerias (DP antigo)", () => {
  it("do início até a véspera do retorno", () => {
    expect(periodoDasFerias({ startDate: d("2026-11-02"), returnDate: d("2026-11-12"), days: 30, status: "APROVADA" })).toEqual({ inicio: "2026-11-02", fim: "2026-11-11" });
  });

  it("sem retorno, pelos dias", () => {
    expect(periodoDasFerias({ startDate: d("2026-11-02"), returnDate: null, days: 10, status: "EM_GOZO" })).toEqual({ inicio: "2026-11-02", fim: "2026-11-11" });
  });

  it("planejada, solicitada, em análise ou cancelada não vale; sem início também não", () => {
    for (const status of ["PLANEJADA", "SOLICITADA", "EM_ANALISE", "CANCELADA"]) {
      expect(periodoDasFerias({ startDate: d("2026-11-02"), returnDate: null, days: 10, status })).toBeNull();
    }
    expect(periodoDasFerias({ startDate: null, returnDate: null, days: 10, status: "APROVADA" })).toBeNull();
  });
});

describe("periodoDasFeriasDoDp2", () => {
  it("do início do gozo pelos dias de gozo", () => {
    expect(periodoDasFeriasDoDp2({ inicioGozo: d("2026-12-14"), diasGozo: 20 })).toEqual({ inicio: "2026-12-14", fim: "2027-01-02" });
    expect(periodoDasFeriasDoDp2({ inicioGozo: d("2026-12-14"), diasGozo: 0 })).toBeNull();
  });
});

describe("periodoDoAfastamento", () => {
  const base = { startDate: d("2026-11-10"), returnDate: null, lostDays: null };

  it("a falta só conta abonada", () => {
    expect(periodoDoAfastamento({ ...base, type: "FALTA", status: "LANCADO" }, HOJE)).toBeNull();
    expect(periodoDoAfastamento({ ...base, type: "FALTA", status: "EM_ANALISE" }, HOJE)).toBeNull();
    expect(periodoDoAfastamento({ ...base, type: "FALTA", status: "APROVADO" }, HOJE)).toEqual({ inicio: "2026-11-10", fim: "2026-11-10" });
  });

  it("reprovado e retorno não contam", () => {
    expect(periodoDoAfastamento({ ...base, type: "ATESTADO_INTEGRAL", status: "REPROVADO" }, HOJE)).toBeNull();
    expect(periodoDoAfastamento({ ...base, type: "RETORNO", status: "CONCLUIDO" }, HOJE)).toBeNull();
  });

  it("atestado pelos dias perdidos; com retorno, até a véspera", () => {
    expect(periodoDoAfastamento({ ...base, type: "ATESTADO_INTEGRAL", status: "LANCADO", lostDays: 3 }, HOJE)).toEqual({ inicio: "2026-11-10", fim: "2026-11-12" });
    expect(periodoDoAfastamento({ ...base, type: "LICENCA", status: "CONCLUIDO", returnDate: d("2026-11-20") }, HOJE)).toEqual({ inicio: "2026-11-10", fim: "2026-11-19" });
  });

  it("afastado sem data de retorno vale até hoje", () => {
    expect(periodoDoAfastamento({ ...base, type: "AFASTAMENTO", status: "AFASTADO" }, HOJE)).toEqual({ inicio: "2026-11-10", fim: HOJE });
  });
});

describe("periodoDaFolgaDaEscala", () => {
  it("a folga da escala, fora a cancelada", () => {
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: true, status: "PLANEJADA" })).toEqual({ inicio: "2026-11-16", fim: "2026-11-16" });
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: true, status: "CANCELADA" })).toBeNull();
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: false, status: "PLANEJADA" })).toBeNull();
  });
});

describe("diasDasAusencias", () => {
  it("junta os períodos num Set de dias", () => {
    const dias = diasDasAusencias([
      { inicio: "2026-11-30", fim: "2026-12-02" },
      { inicio: "2026-12-02", fim: "2026-12-02" },
    ]);
    expect([...dias].sort()).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("um registro torto não vira anos de folga", () => {
    expect(diasDasAusencias([{ inicio: "2020-01-01", fim: "2030-01-01" }]).size).toBe(MAXIMO_DE_DIAS_POR_AUSENCIA);
  });
});

// Notion 07/12, ponto 19.12 (FUN-1192): o registro de que a pessoa não
// trabalhou feito DEPOIS do dia. A sequência é refeita a cada leitura com os
// registros do momento — nada fica gravado —, então o lançamento retroativo
// conserta a sequência, o recorde e as conquistas de sequência.
describe("registro de ausência lançado depois do dia (19.12)", () => {
  // Novembro de 2026: segunda 09 a sexta 13 feitos e segunda 16 feita; terça 17
  // e quarta 18 sem o desafio; quinta 19 e sexta 20 feitos.
  const feitos = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-19", "2026-11-20"];
  const SEM_REGISTRO: RegistrosDeAusencia = { ferias: [], feriasDoDp2: [], afastamentos: [], folgas: [] };
  const atestado = { type: "ATESTADO_INTEGRAL", status: "LANCADO", startDate: d("2026-11-17"), returnDate: d("2026-11-19"), lostDays: 2 };
  const ler = (r: RegistrosDeAusencia, hoje: string) => {
    const ausencias = ausenciasDosRegistros(r, hoje);
    return { seq: sequenciaDeDias(feitos, hoje, new Set(), ausencias), quadro: quadroDaSequencia(feitos, hoje, new Map(), undefined, ausencias) };
  };
  const estadoDo = (quadro: ReturnType<typeof quadroDaSequencia>, dia: string) => quadro.flatMap((s) => s.dias).find((x) => x.dia === dia)?.estado;

  it("na sexta, sem o atestado, a terça gastou a folga e a quarta zerou", () => {
    const { seq, quadro } = ler(SEM_REGISTRO, "2026-11-20");
    expect(seq).toMatchObject({ atual: 2, maior: 6 });
    expect(estadoDo(quadro, "2026-11-18")).toBe("perdido");
  });

  it("o atestado lançado na segunda seguinte conserta a sequência, o recorde e o quadro", () => {
    const { seq, quadro } = ler({ ...SEM_REGISTRO, afastamentos: [atestado] }, "2026-11-23");
    // Terça e quarta ausentes: não quebram nem gastam a folga; também não somam.
    expect(seq).toMatchObject({ atual: 8, maior: 8, folgaUsada: false });
    expect(estadoDo(quadro, "2026-11-17")).toBe("ausencia");
    expect(estadoDo(quadro, "2026-11-18")).toBe("ausencia");
  });

  it("o recorde corrigido solta a conquista de sequência na leitura seguinte", () => {
    const antes = ler(SEM_REGISTRO, "2026-11-23").seq.maior;
    const depois = ler({ ...SEM_REGISTRO, afastamentos: [atestado] }, "2026-11-23").seq.maior;
    expect(codigosQueTem({ ...SEM_FATOS, maiorSequencia: antes })).not.toContain("sequencia-7");
    expect(codigosQueTem({ ...SEM_FATOS, maiorSequencia: depois })).toContain("sequencia-7");
  });

  it("a falta abonada depois (de em análise para aprovada) também conserta", () => {
    const falta = { type: "FALTA", startDate: d("2026-11-18"), returnDate: null, lostDays: 1 };
    expect(ler({ ...SEM_REGISTRO, afastamentos: [{ ...falta, status: "EM_ANALISE" }] }, "2026-11-23").seq.atual).toBe(2);
    // Só a quarta abonada: a terça gasta a folga da semana, e a sequência segue.
    expect(ler({ ...SEM_REGISTRO, afastamentos: [{ ...falta, status: "APROVADO" }] }, "2026-11-23").seq).toMatchObject({ atual: 8, maior: 8, folgaUsada: false });
  });

  it("a folga marcada na escala depois do dia também conserta; cancelada, volta a quebrar", () => {
    const folga = { date: d("2026-11-18"), dayOff: true, status: "PLANEJADA" };
    expect(ler({ ...SEM_REGISTRO, folgas: [folga] }, "2026-11-23").seq).toMatchObject({ atual: 8, maior: 8 });
    expect(ler({ ...SEM_REGISTRO, folgas: [{ ...folga, status: "CANCELADA" }] }, "2026-11-23").seq).toMatchObject({ atual: 2, maior: 6 });
  });

  it("as férias lançadas depois, do DP antigo e do DP 2", () => {
    const ferias = { startDate: d("2026-11-17"), returnDate: d("2026-11-19"), days: 2, status: "CONCLUIDA" };
    expect(ler({ ...SEM_REGISTRO, ferias: [ferias] }, "2026-11-23").seq.atual).toBe(8);
    expect(ler({ ...SEM_REGISTRO, feriasDoDp2: [{ inicioGozo: d("2026-11-17"), diasGozo: 2 }] }, "2026-11-23").seq.atual).toBe(8);
  });
});
