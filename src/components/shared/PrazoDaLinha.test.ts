import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrazoDaLinha, situacaoDoPrazo, textoDoPerto, textoDoPrazoParaFiltro } from "./PrazoDaLinha";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// Decisão D4 do Kauan (06/12/2026, MEL-1083): selo só no prazo que pede ação.
describe("PrazoDaLinha", () => {
  const agora = new Date("2026-12-06T12:00:00Z");
  const ROTULOS = { vencido: "Vencida", longe: "A vencer" };

  it("separa vencido, perto de vencer (com os dias) e no prazo", () => {
    expect(situacaoDoPrazo(new Date("2026-11-16T00:00:00Z"), agora, 60)).toEqual({ tipo: "vencido" });
    expect(situacaoDoPrazo(new Date("2027-01-16T00:00:00Z"), agora, 60)).toEqual({ tipo: "perto", dias: 41 });
    expect(situacaoDoPrazo(new Date("2027-07-04T00:00:00Z"), agora, 60)).toEqual({ tipo: "longe" });
    expect(situacaoDoPrazo(null, agora, 60)).toBeNull();
  });

  it("diz os dias por extenso", () => {
    expect(textoDoPerto(0)).toBe("Vence hoje");
    expect(textoDoPerto(1)).toBe("Vence em 1 dia");
    expect(textoDoPerto(41)).toBe("Vence em 41 dias");
  });

  it("dá ao funil um valor só para o perto de vencer", () => {
    expect(textoDoPrazoParaFiltro({ tipo: "perto", dias: 3 }, ROTULOS, 60)).toBe("Vence em até 60 dias");
    expect(textoDoPrazoParaFiltro({ tipo: "vencido" }, ROTULOS, 60)).toBe("Vencida");
    expect(textoDoPrazoParaFiltro(null, ROTULOS, 60)).toBe("A vencer");
  });

  it("põe selo no vencido e no perto, e texto no resto", () => {
    const html = (s: Parameters<typeof PrazoDaLinha>[0]["situacao"]) =>
      renderToStaticMarkup(React.createElement(PrazoDaLinha, { situacao: s, rotulos: ROTULOS }));
    expect(html({ tipo: "vencido" })).toContain("rounded-full");
    expect(html({ tipo: "perto", dias: 41 })).toMatch(/rounded-full[^>]*>Vence em 41 dias/);
    expect(html({ tipo: "longe" })).not.toContain("rounded-full");
    expect(html({ tipo: "longe" })).toContain("A vencer");
  });
});
