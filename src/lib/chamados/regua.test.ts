import { describe, expect, it } from "vitest";
import { REGUA_PADRAO, diaDoEncerramento, janelaFechou, lerRegua, passoDaRegua, reguaSchema, textoDoEncerramento } from "./regua";

const semFeriado = new Set<string>();

describe("régua do chamado (02/12/2026, funcionalidade-980)", () => {
  it("a régua gravada vale; sem ela ou inválida, a padrão (3; 2 e 4; 5)", () => {
    expect(lerRegua(null)).toEqual(REGUA_PADRAO);
    expect(lerRegua({ diasParaFechar: 5 })).toEqual({ ...REGUA_PADRAO, diasParaFechar: 5 });
    expect(lerRegua({ primeiroLembrete: 4, segundoLembrete: 2 })).toEqual(REGUA_PADRAO);
    expect(reguaSchema.safeParse({ diasParaFechar: 3, primeiroLembrete: 2, segundoLembrete: 2, encerrarNoDia: 5 }).success).toBe(false);
    expect(reguaSchema.safeParse({ diasParaFechar: 0, primeiroLembrete: 1, segundoLembrete: 2, encerrarNoDia: 3 }).success).toBe(false);
  });

  it("a espera por quem pediu: lembrete no 2º e no 4º dia útil, encerra no 5º", () => {
    // Quarta 02/12/2026: 2º dia útil = sexta 04/12; 4º = terça 08/12; 5º = quarta 09/12.
    const desde = "2026-12-02";
    expect(passoDaRegua(desde, "2026-12-03", REGUA_PADRAO, semFeriado)).toBeNull();
    expect(passoDaRegua(desde, "2026-12-04", REGUA_PADRAO, semFeriado)).toBe("lembrete1");
    expect(passoDaRegua(desde, "2026-12-07", REGUA_PADRAO, semFeriado)).toBe("lembrete1");
    expect(passoDaRegua(desde, "2026-12-08", REGUA_PADRAO, semFeriado)).toBe("lembrete2");
    expect(passoDaRegua(desde, "2026-12-09", REGUA_PADRAO, semFeriado)).toBe("encerrar");
    expect(diaDoEncerramento(desde, REGUA_PADRAO, semFeriado)).toBe("2026-12-09");
  });

  it("feriado não conta", () => {
    expect(passoDaRegua("2026-12-02", "2026-12-04", REGUA_PADRAO, new Set(["2026-12-03"]))).toBeNull();
    expect(diaDoEncerramento("2026-12-02", REGUA_PADRAO, new Set(["2026-12-03"]))).toBe("2026-12-10");
  });

  it("o resolvido fecha depois de 3 dias úteis", () => {
    expect(janelaFechou("2026-12-02", "2026-12-04", REGUA_PADRAO, semFeriado)).toBe(false);
    expect(janelaFechou("2026-12-02", "2026-12-07", REGUA_PADRAO, semFeriado)).toBe(true);
  });

  it("o texto do encerramento diz como reabrir", () => {
    expect(textoDoEncerramento(REGUA_PADRAO)).toMatch(/em até 3 dias úteis para reabrir/);
    expect(textoDoEncerramento({ ...REGUA_PADRAO, diasParaFechar: 1 })).toMatch(/em até 1 dia útil/);
  });
});
