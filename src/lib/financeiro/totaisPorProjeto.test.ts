import { describe, expect, it } from "vitest";
import { SEM_PROJETO, totaisPorProjeto } from "./totaisPorProjeto";

// O total por projeto da lista de contas (08/12/2026, MEL-1150 fase 1, módulo 2).
describe("totaisPorProjeto", () => {
  const nomes = new Map([
    ["p1", "Obra A"],
    ["p2", "Contrato B"],
  ]);

  it("um projeto por linha, do maior para o menor, e as sem projeto no fim", () => {
    const r = totaisPorProjeto(
      [
        { projetoId: null, contas: 4, valorCentavos: 90_000, pagoCentavos: 10_000 },
        { projetoId: "p1", contas: 2, valorCentavos: 30_000, pagoCentavos: 30_000 },
        { projetoId: "p2", contas: 3, valorCentavos: 50_000, pagoCentavos: 5_000 },
      ],
      [
        { projetoId: "p2", saldoCentavos: 45_000 },
        { projetoId: null, saldoCentavos: 80_000 },
      ],
      nomes
    );
    expect(r?.linhas.map((l) => [l.nome, l.contas, l.totalCentavos, l.pagoCentavos, l.emAbertoCentavos])).toEqual([
      ["Contrato B", 3, 50_000, 5_000, 45_000],
      ["Obra A", 2, 30_000, 30_000, 0],
      [SEM_PROJETO, 4, 90_000, 10_000, 80_000],
    ]);
    expect(r?.projetos).toBe(2);
    expect(r?.totalCentavos).toBe(170_000);
  });

  it("nenhuma conta com projeto: sem quadro", () => {
    expect(totaisPorProjeto([{ projetoId: null, contas: 5, valorCentavos: 1, pagoCentavos: 0 }], [], nomes)).toBeNull();
    expect(totaisPorProjeto([], [], nomes)).toBeNull();
  });

  it("projeto apagado do cadastro aparece sem nome, e saldo negativo (baixa com juros) não passa de zero", () => {
    const r = totaisPorProjeto(
      [{ projetoId: "p9", contas: 1, valorCentavos: 100, pagoCentavos: 0 }],
      [{ projetoId: "p9", saldoCentavos: -20 }],
      nomes
    );
    expect(r?.linhas[0]).toMatchObject({ nome: "(sem nome)", emAbertoCentavos: 0 });
  });
});
