import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { textoDaReabertura } from "./reabertura";

// Reabrir a competência lança as faltas e as horas extras que esperavam por
// ela, como a mensagem da falta promete (08/12/2026, BUG-1273).

describe("textoDaReabertura", () => {
  it("sem nada esperando, o texto de sempre", () => {
    expect(textoDaReabertura(false, 0, 0)).toBe("Competência reaberta.");
    expect(textoDaReabertura(true, 0, 0)).toBe("Competência reaberta, com o S-1298 pronto na fila do eSocial.");
  });

  it("com lançamentos, diz quantos entraram e pede o cálculo", () => {
    expect(textoDaReabertura(false, 1, 0)).toBe("Competência reaberta. Entraram 1 hora extra aprovada que esperavam a competência: calcule de novo.");
    expect(textoDaReabertura(true, 2, 3)).toBe(
      "Competência reaberta, com o S-1298 pronto na fila do eSocial. Entraram 2 horas extras aprovadas e 3 faltas que esperavam a competência: calcule de novo."
    );
  });
});

describe("reabrirCompetenciaAction", () => {
  it("lança as horas extras e as faltas depois de reabrir", () => {
    const acoes = readFileSync(path.join(process.cwd(), "src", "app", "(app)", "dp2", "actions.ts"), "utf8");
    const corpo = acoes.slice(acoes.indexOf("export async function reabrirCompetenciaAction("));
    const fim = corpo.indexOf("\nexport async function", 10);
    const reabrir = corpo.slice(0, fim);
    const reabre = reabrir.indexOf('situacao: "CALCULADA"');
    expect(reabre).toBeGreaterThan(0);
    expect(reabrir.indexOf("await lancarHorasExtrasDaCompetencia(a.tenantId, id, a.userId)")).toBeGreaterThan(reabre);
    expect(reabrir.indexOf("await lancarFaltasDaCompetencia(a.tenantId, id, a.userId)")).toBeGreaterThan(reabre);
  });

  it("a mensagem da falta lançada com a competência fechada continua dizendo para reabrir", () => {
    const ausencias = readFileSync(path.join(process.cwd(), "src", "app", "(app)", "dp2", "acoes", "ausencias.ts"), "utf8");
    expect(ausencias).toMatch(/está fechada: reabra para a falta descontar/);
  });
});
