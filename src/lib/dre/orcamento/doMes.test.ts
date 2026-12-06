import { describe, expect, it } from "vitest";
import { MODELO_PADRAO } from "@/lib/dre/estrutura";
import { copiarMes, magnitudeDoGrupo, mesDaTela, nomeDoMes, orcamentoDoMes } from "./doMes";

// O orçamento do mês no formato do Orçamento de caixa do Omie (06/12/2026, MEL-1150).
const receita = MODELO_PADRAO.grupos.find((g) => g.origem === "recebimento")!.code;
const despesa = MODELO_PADRAO.grupos.find((g) => g.origem === "pagamento")!.code;

describe("orcamentoDoMes", () => {
  it("previsto da grade, a realizar e realizado do motor, todos em magnitude", () => {
    const r = orcamentoDoMes(
      12,
      [
        { groupCode: receita, month: 12, centavos: 1_000_000 },
        { groupCode: despesa, month: 12, centavos: 300_000 },
        { groupCode: despesa, month: 11, centavos: 999_999 },
      ],
      { [receita]: 200_000, [despesa]: -50_000 },
      { [receita]: 700_000, [despesa]: -310_000 },
      MODELO_PADRAO
    );
    const daReceita = r.linhas.find((l) => l.code === receita)!;
    const daDespesa = r.linhas.find((l) => l.code === despesa)!;
    expect(daReceita).toMatchObject({ previsto: 1_000_000, aRealizar: 200_000, realizado: 700_000, saldo: 100_000 });
    // A despesa passou do previsto: saldo negativo.
    expect(daDespesa).toMatchObject({ previsto: 300_000, aRealizar: 50_000, realizado: 310_000, saldo: -60_000 });
    expect(r.entradas.previsto).toBe(1_000_000);
    expect(r.saidas.realizado).toBe(310_000);
  });

  it("grupo sem nada nas três colunas fica de fora", () => {
    const r = orcamentoDoMes(3, [{ groupCode: receita, month: 3, centavos: 500 }], {}, {}, MODELO_PADRAO);
    expect(r.linhas.map((l) => l.code)).toEqual([receita]);
    expect(orcamentoDoMes(3, [], {}, {}, MODELO_PADRAO).linhas).toEqual([]);
  });

  it("devolução numa despesa vira magnitude negativa, sem esconder", () => {
    expect(magnitudeDoGrupo("pagamento", 1200)).toBe(-1200);
    expect(magnitudeDoGrupo("recebimento", -300)).toBe(-300);
  });
});

describe("mesDaTela", () => {
  it("o pedido vale; sem ele, o mês de hoje, dezembro num ano que passou e janeiro num que vem", () => {
    expect(mesDaTela("7", 2026, "2026-12-06")).toBe(7);
    expect(mesDaTela(undefined, 2026, "2026-12-06")).toBe(12);
    expect(mesDaTela("13", 2026, "2026-05-06")).toBe(5);
    expect(mesDaTela(undefined, 2025, "2026-05-06")).toBe(12);
    expect(mesDaTela("abc", 2027, "2026-05-06")).toBe(1);
  });
});

describe("copiarMes", () => {
  it("o mês de destino fica só com o que veio do de origem", () => {
    const linhas = [
      { groupCode: "a", month: 11, centavos: 100 },
      { groupCode: "b", month: 11, centavos: 0 },
      { groupCode: "a", month: 12, centavos: 999 },
      { groupCode: "c", month: 12, centavos: 5 },
    ];
    const r = copiarMes(linhas, 11, 12);
    expect(r.copiadas).toEqual([{ groupCode: "a", month: 12, centavos: 100 }]);
    expect(r.mantidas.every((l) => l.month !== 12)).toBe(true);
  });
});

it("o nome do mês", () => {
  expect(nomeDoMes(2026, 12)).toBe("Dezembro de 2026");
  expect(nomeDoMes(2026, 3)).toBe("Março de 2026");
});
