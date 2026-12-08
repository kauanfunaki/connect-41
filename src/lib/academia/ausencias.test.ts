import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_DIAS_POR_AUSENCIA,
  diasDasAusencias,
  periodoDaFolgaDaEscala,
  periodoDasFerias,
  periodoDasFeriasDoDp2,
  periodoDoAfastamento,
} from "./ausencias";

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
