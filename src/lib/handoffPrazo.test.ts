import { describe, it, expect } from "vitest";
import { erroDoPrazo, isoDoPrazo, prazoBR, prazoParaGravar, seloDoPrazo, situacaoDoPrazo } from "./handoffPrazo";

// O prazo de verdade da transferência (02/12/2026, melhoria-959).
// Meio-dia em São Paulo de 02/12/2026.
const AGORA = new Date("2026-12-02T15:00:00Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("erroDoPrazo", () => {
  it("em branco é certo: o prazo é opcional", () => {
    expect(erroDoPrazo("", "2026-12-02")).toBeNull();
    expect(erroDoPrazo(null, "2026-12-02")).toBeNull();
  });

  it("hoje e adiante são certos; antes de hoje, não", () => {
    expect(erroDoPrazo("2026-12-02", "2026-12-02")).toBeNull();
    expect(erroDoPrazo("2027-01-15", "2026-12-02")).toBeNull();
    expect(erroDoPrazo("2026-12-01", "2026-12-02")).toMatch(/já passou/);
  });

  it("data que não existe ou fora do formato é erro", () => {
    expect(erroDoPrazo("2026-02-30", "2026-01-01")).toMatch(/inválida/);
    expect(erroDoPrazo("17/12/2026", "2026-01-01")).toMatch(/inválida/);
  });
});

describe("prazoParaGravar", () => {
  it("grava a data à meia-noite UTC, como a coluna DATE guarda", () => {
    const r = prazoParaGravar(" 2026-12-17 ", "2026-12-02");
    expect(r).toEqual({ ok: true, prazo: dia("2026-12-17") });
    if (r.ok && r.prazo) {
      expect(isoDoPrazo(r.prazo)).toBe("2026-12-17");
      expect(prazoBR(r.prazo)).toBe("17/12/2026");
    }
  });

  it("em branco fica sem prazo; data errada volta o erro", () => {
    expect(prazoParaGravar("", "2026-12-02")).toEqual({ ok: true, prazo: null });
    expect(prazoParaGravar("2026-11-30", "2026-12-02")).toMatchObject({ ok: false });
  });

  it("modelo sem prazo ignora a data que chegar (envio montado à mão)", () => {
    expect(prazoParaGravar("2026-12-17", "2026-12-02", false)).toEqual({ ok: true, prazo: null });
    expect(prazoParaGravar("2020-01-01", "2026-12-02", false)).toEqual({ ok: true, prazo: null });
  });
});

describe("situacaoDoPrazo", () => {
  it("conta pelo dia de São Paulo: o prazo de hoje vence hoje, não está vencido", () => {
    expect(situacaoDoPrazo(dia("2026-12-02"), AGORA)).toEqual({ situacao: "VENCENDO", dias: 0 });
    // 23h em São Paulo ainda é o mesmo dia (02h UTC do dia seguinte).
    expect(situacaoDoPrazo(dia("2026-12-02"), new Date("2026-12-03T02:00:00Z"))).toEqual({ situacao: "VENCENDO", dias: 0 });
  });

  it("perto = a régua da Gestão (3 dias); depois disso, no prazo", () => {
    expect(situacaoDoPrazo(dia("2026-12-05"), AGORA)).toEqual({ situacao: "VENCENDO", dias: 3 });
    expect(situacaoDoPrazo(dia("2026-12-06"), AGORA)).toEqual({ situacao: "NO_PRAZO", dias: 4 });
    expect(situacaoDoPrazo(dia("2026-12-06"), AGORA, 5)).toEqual({ situacao: "VENCENDO", dias: 4 });
  });

  it("o dia que passou é vencido, com os dias de atraso", () => {
    expect(situacaoDoPrazo(dia("2026-12-01"), AGORA)).toEqual({ situacao: "VENCIDO", dias: 1 });
    expect(situacaoDoPrazo(dia("2026-11-22"), AGORA)).toEqual({ situacao: "VENCIDO", dias: 10 });
  });
});

describe("seloDoPrazo", () => {
  it("perto de vencer, atenção; vencido, perigo", () => {
    expect(seloDoPrazo(dia("2026-12-02"), AGORA)).toEqual({ rotulo: "Vence hoje", tom: "atencao", situacao: "VENCENDO" });
    expect(seloDoPrazo(dia("2026-12-03"), AGORA)?.rotulo).toBe("Vence amanhã");
    expect(seloDoPrazo(dia("2026-12-04"), AGORA)?.rotulo).toBe("Vence em 2 dias");
    expect(seloDoPrazo(dia("2026-12-01"), AGORA)).toEqual({ rotulo: "Venceu ontem", tom: "perigo", situacao: "VENCIDO" });
    expect(seloDoPrazo(dia("2026-11-28"), AGORA)?.rotulo).toBe("Venceu há 4 dias");
  });

  it("sem selo: sem prazo, prazo longe ou transferência finalizada", () => {
    expect(seloDoPrazo(null, AGORA)).toBeNull();
    expect(seloDoPrazo(dia("2026-12-20"), AGORA)).toBeNull();
    expect(seloDoPrazo(dia("2026-11-28"), AGORA, true)).toBeNull();
  });
});
