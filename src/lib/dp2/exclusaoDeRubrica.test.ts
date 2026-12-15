import { describe, expect, it } from "vitest";
import { SEM_USO, basesComARubrica, decidirExclusao, descreverUso, foiUsada } from "./exclusaoDeRubrica";

const livre = { codigo: "009", papel: null, ativa: true };

describe("quando a rubrica pode ser excluída", () => {
  it("a livre que nunca foi usada pode", () => {
    expect(decidirExclusao(livre, SEM_USO)).toEqual({ pode: true });
  });

  it("a do motor nunca, nem sem uso, e não oferece desativar", () => {
    const d = decidirExclusao({ codigo: "001", papel: "SALARIO", ativa: true }, SEM_USO);
    expect(d.pode).toBe(false);
    if (!d.pode) {
      expect(d.desativar).toBe(false);
      expect(d.motivo).toMatch(/do motor/);
    }
  });

  it.each([
    ["lançamento", { lancamentos: 1 }],
    ["rubrica fixa", { fixas: 2 }],
    ["saldo de média", { saldosDeMedia: 1 }],
    ["cálculo", { calculos: 5 }],
    ["base de cálculo", { bases: ["B01"] }],
  ])("a usada em %s não pode, e oferece desativar", (_, parcial) => {
    const d = decidirExclusao(livre, { ...SEM_USO, ...parcial });
    expect(d.pode).toBe(false);
    if (!d.pode) {
      expect(d.desativar).toBe(true);
      expect(d.motivo).toMatch(/Desative-a/);
    }
  });

  it("a usada que já está desativada não oferece desativar de novo", () => {
    const d = decidirExclusao({ ...livre, ativa: false }, { ...SEM_USO, lancamentos: 3 });
    expect(d).toMatchObject({ pode: false, desativar: false });
    if (!d.pode) expect(d.motivo).toMatch(/já está desativada/);
  });

  it("a inativa sem uso pode ser excluída", () => {
    expect(decidirExclusao({ ...livre, ativa: false }, SEM_USO)).toEqual({ pode: true });
  });
});

describe("o uso escrito", () => {
  it("junta as partes com vírgula e o último com 'e'", () => {
    expect(descreverUso({ lancamentos: 3, fixas: 1, saldosDeMedia: 0, calculos: 5, bases: [] })).toBe("3 lançamentos, 1 rubrica fixa de contrato e 5 cálculos");
    expect(descreverUso({ ...SEM_USO, calculos: 1 })).toBe("1 cálculo");
    expect(descreverUso({ ...SEM_USO, bases: ["B01", "B02"] })).toBe("as bases de cálculo B01, B02");
    expect(descreverUso(SEM_USO)).toBe("");
  });

  it("foiUsada olha todas as contagens e as bases", () => {
    expect(foiUsada(SEM_USO)).toBe(false);
    expect(foiUsada({ ...SEM_USO, bases: ["B01"] })).toBe(true);
    expect(foiUsada({ ...SEM_USO, saldosDeMedia: 1 })).toBe(true);
  });
});

describe("bases de cálculo com a rubrica", () => {
  it("acha o código nos termos e ignora o resto", () => {
    const bases = [
      { codigo: "B01", termos: [{ codigo: "009", sinal: 1 }, { codigo: "PROVENTOS", sinal: 1 }] },
      { codigo: "B02", termos: [{ codigo: "010", sinal: -1 }] },
      { codigo: "B03", termos: null },
      { codigo: "B04", termos: ["009"] },
    ];
    expect(basesComARubrica("009", bases)).toEqual(["B01"]);
    expect(basesComARubrica("999", bases)).toEqual([]);
  });
});
