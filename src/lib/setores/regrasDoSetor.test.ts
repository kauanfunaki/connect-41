import { describe, expect, it } from "vitest";
import { MODULE_CATALOG } from "@/lib/module-catalog";
import { TROCAS_PADRAO, definirTroca, gravarTrocas, lerTrocas, trocasDoSetor } from "./regrasDoSetor";

// As regras do setor (04/12/2026, MEL-1063, ponto 23 · A).
describe("trocas de tela por setor", () => {
  it("sem escolha, valem as do Connect: Tech e Recrutamento", () => {
    expect(trocasDoSetor("tech", {})).toEqual([{ tela: "espacos", modulo: "tech_controle_interno", padrao: true }]);
    expect(trocasDoSetor("recrutamento", {})).toEqual([{ tela: "atendimento", modulo: "recrutamento_whatsapp", padrao: true }]);
    expect(trocasDoSetor("bpo", {})).toEqual([]);
  });

  it("os padrões apontam para módulos que existem, no setor certo", () => {
    for (const [setor, trocas] of Object.entries(TROCAS_PADRAO)) {
      for (const modulo of Object.values(trocas)) {
        expect(MODULE_CATALOG.find((m) => m.code === modulo)?.sectorCode, modulo).toBe(setor);
      }
    }
  });

  it("módulo desligado ou de fora do setor não troca: a tela de sempre volta", () => {
    expect(trocasDoSetor("tech", {}, () => false)).toEqual([]);
  });

  it("tirar a troca padrão grava null; pôr de volta apaga a escolha", () => {
    const sem = definirTroca({}, "tech", "espacos", null);
    expect(sem).toEqual({ espacos: null });
    expect(trocasDoSetor("tech", sem)).toEqual([]);
    expect(definirTroca(sem, "tech", "espacos", "tech_controle_interno")).toEqual({});
  });

  it("troca nova num setor sem padrão", () => {
    const t = definirTroca({}, "bpo", "atendimento", "bpo_comunicacao");
    expect(trocasDoSetor("bpo", t)).toEqual([{ tela: "atendimento", modulo: "bpo_comunicacao", padrao: false }]);
  });

  it("lê e grava só o que conhece; sem escolha, grava nulo", () => {
    expect(lerTrocas('{"espacos":"tech_controle_interno","agenda":"x","atendimento":null}')).toEqual({ espacos: "tech_controle_interno", atendimento: null });
    expect(lerTrocas("quebrado")).toEqual({});
    expect(lerTrocas('{"espacos":"<script>"}')).toEqual({});
    expect(gravarTrocas({})).toBeNull();
    expect(gravarTrocas({ atendimento: "bpo_comunicacao" })).toBe('{"atendimento":"bpo_comunicacao"}');
  });
});
