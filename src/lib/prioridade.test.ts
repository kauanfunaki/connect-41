import { describe, expect, it } from "vitest";
import {
  NIVEIS_DE_PRIORIDADE,
  NIVEL_DA_DRE,
  NIVEL_DAS_TRANSFERENCIAS,
  NIVEL_DAS_VAGAS,
  NIVEL_DO_SOCIETARIO,
  NIVEL_DOS_CHAMADOS,
  ehNivelDePrioridade,
  nivelDaTarefa,
  nivelDoControleInterno,
  pedeAtencao,
  rotuloDaPrioridade,
} from "./prioridade";

// Uma escala só para a prioridade do Connect (04/12/2026, MEL-1067).
describe("a escala da prioridade", () => {
  it("tem quatro níveis, com os rótulos de sempre", () => {
    expect(NIVEIS_DE_PRIORIDADE.map(rotuloDaPrioridade)).toEqual(["Baixa", "Média", "Alta", "Urgente"]);
    expect(rotuloDaPrioridade(null)).toBe("Sem prioridade");
  });

  it("só Alta e Urgente pedem atenção", () => {
    expect(NIVEIS_DE_PRIORIDADE.filter(pedeAtencao)).toEqual(["alta", "urgente"]);
    expect(pedeAtencao(null)).toBe(false);
  });

  it("reconhece o nível e recusa o resto", () => {
    expect(ehNivelDePrioridade("media")).toBe(true);
    expect(ehNivelDePrioridade("MEDIA")).toBe(false);
    expect(ehNivelDePrioridade(2)).toBe(false);
  });
});

describe("o valor gravado de cada módulo", () => {
  it("o NORMAL do Societário é a Média", () => {
    expect(NIVEL_DO_SOCIETARIO.NORMAL).toBe("media");
    expect(rotuloDaPrioridade(NIVEL_DO_SOCIETARIO.NORMAL)).toBe("Média");
  });

  it("Chamados, Transferências, Vagas e DRE caem na mesma escala", () => {
    expect(Object.values(NIVEL_DOS_CHAMADOS)).toEqual(["baixa", "media", "alta", "urgente"]);
    expect(Object.values(NIVEL_DAS_TRANSFERENCIAS)).toEqual(["baixa", "media", "alta", "urgente"]);
    expect(Object.values(NIVEL_DAS_VAGAS)).toEqual(["baixa", "media", "alta"]);
    expect(NIVEL_DA_DRE.Alta).toBe("alta");
  });

  it("o Controle interno grava de 0 a 3", () => {
    expect([0, 1, 2, 3].map(nivelDoControleInterno)).toEqual(["baixa", "media", "alta", "urgente"]);
    expect(nivelDoControleInterno(9)).toBe("urgente");
  });

  it("as Tarefas: 0 é sem prioridade, 1 Alta, 2 Urgente", () => {
    expect([0, 1, 2].map(nivelDaTarefa)).toEqual([null, "alta", "urgente"]);
  });
});
