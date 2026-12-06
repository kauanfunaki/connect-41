import { describe, expect, it } from "vitest";
import { mencionaAlgum, semAlcance, type Cobertura } from "./alcance";

// O alcance da bateria de isolamento (TES-1117): só conta como testada a entrada
// cujo id do outro escritório chegou ao banco.

const ID_DO_B = "0b0b0b0b-0000-4000-8000-00000000000b";

describe("mencionaAlgum", () => {
  it("acha o id em qualquer profundidade dos argumentos da operação", () => {
    expect(mencionaAlgum({ where: { id: ID_DO_B, tenantId: "t-a" } }, [ID_DO_B])).toBe(true);
    expect(mencionaAlgum({ where: { OR: [{ companyId: { in: ["x", ID_DO_B] } }] } }, [ID_DO_B])).toBe(true);
    expect(mencionaAlgum({ data: { valor: BigInt(10), nome: "Teste" } }, [ID_DO_B])).toBe(false);
  });

  it("sem id vigiado, nada alcança", () => {
    expect(mencionaAlgum({ where: { id: ID_DO_B } }, [])).toBe(false);
  });
});

describe("semAlcance", () => {
  it("lista só quem recebeu id do outro e não o levou ao banco", () => {
    const c = new Map<string, Cobertura>([
      ["b#x", { comIdDoOutro: true, alcancou: false }],
      ["a#y", { comIdDoOutro: true, alcancou: true }],
      ["c#z", { comIdDoOutro: false, alcancou: false }],
      ["a#w", { comIdDoOutro: true, alcancou: false }],
    ]);
    expect(semAlcance(c)).toEqual(["a#w", "b#x"]);
  });
});
