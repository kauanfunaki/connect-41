import { describe, expect, it } from "vitest";
import { erroDoPremio, premioSemNada, premiosQueAparecem } from "./premio";

// O prêmio do mês com interruptor (06/12/2026, MEL-1143).
describe("prêmio do mês com interruptor", () => {
  const gravado = { texto: "Chocolate", textoEvolucao: "Um vale-café", podioLigado: true, evolucaoLigada: true };

  it("aparece só o prêmio ligado e com texto", () => {
    expect(premiosQueAparecem(gravado)).toEqual({ podio: "Chocolate", evolucao: "Um vale-café" });
    expect(premiosQueAparecem({ ...gravado, podioLigado: false })).toEqual({ podio: null, evolucao: "Um vale-café" });
    expect(premiosQueAparecem({ ...gravado, evolucaoLigada: false })).toEqual({ podio: "Chocolate", evolucao: null });
    expect(premiosQueAparecem({ ...gravado, texto: "" })).toEqual({ podio: null, evolucao: "Um vale-café" });
    expect(premiosQueAparecem(null)).toEqual({ podio: null, evolucao: null });
  });

  it("ligado sem texto é erro; desligado sem texto, não", () => {
    const pedido = { texto: "", textoEvolucao: "", podioLigado: false, evolucaoLigada: false };
    expect(erroDoPremio(pedido)).toBeNull();
    expect(erroDoPremio({ ...pedido, podioLigado: true })).toMatch(/pódio/);
    expect(erroDoPremio({ ...pedido, evolucaoLigada: true })).toMatch(/maior evolução/);
    expect(erroDoPremio({ ...pedido, evolucaoLigada: true, textoEvolucao: "Café" })).toBeNull();
  });

  it("desligado guarda o texto; a linha só sai sem texto nenhum", () => {
    expect(premioSemNada({ texto: "Chocolate", textoEvolucao: "", podioLigado: false, evolucaoLigada: false })).toBe(false);
    expect(premioSemNada({ texto: "", textoEvolucao: "", podioLigado: false, evolucaoLigada: false })).toBe(true);
  });
});
