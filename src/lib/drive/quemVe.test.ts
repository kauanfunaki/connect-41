import { describe, expect, it } from "vitest";
import { condicoesDeQuemVeAsListas } from "./quemVe";
import { listasDoCaminho, podeVerCaminho } from "./regras";
import type { PastaDoDrive } from "./regras";

// O aviso de vencimento vai para quem vê a pasta (MIG-1120, passo B): o
// filtro no banco precisa ser a mesma régua da tela.

const pasta = (id: string, parentId: string | null, setores: string[]): PastaDoDrive => ({
  id, name: id, parentId, companyId: "emp", setores, systemKey: null, sharedWithPortal: false, deletedAt: null,
});

/** As condições aplicadas a uma pessoa de mentira: o que o banco faria com o `where`. */
function passa(condicoes: ReturnType<typeof condicoesDeQuemVeAsListas>, setoresDaPessoa: string[]) {
  return condicoes.every((c) => c.sectors.some.sectorCode.in.some((s) => setoresDaPessoa.includes(s)));
}

describe("condicoesDeQuemVeAsListas", () => {
  it("uma condição por lista do caminho", () => {
    expect(condicoesDeQuemVeAsListas([["controladoria", "societario"], ["fiscal"]])).toEqual([
      { sectors: { some: { sectorCode: { in: ["controladoria", "societario"] } } } },
      { sectors: { some: { sectorCode: { in: ["fiscal"] } } } },
    ]);
  });

  it("caminho sem lista não restringe por setor", () => {
    expect(condicoesDeQuemVeAsListas([])).toEqual([]);
  });

  it("dá o mesmo resultado que a régua da tela, pessoa a pessoa", () => {
    // Contrato com a 41 (Controladoria e Societário) › Débitos (Societário e Fiscal)
    const caminho = [pasta("contrato", null, ["controladoria", "societario"]), pasta("debitos", "contrato", ["societario", "fiscal"])];
    const condicoes = condicoesDeQuemVeAsListas(listasDoCaminho(caminho));
    const quem = (setores: string[]) => ({ role: "ANALYST", sectors: setores }) as unknown as Parameters<typeof podeVerCaminho>[0];
    for (const setores of [["societario"], ["controladoria"], ["fiscal"], ["controladoria", "fiscal"], ["dp"], []]) {
      expect(passa(condicoes, setores), setores.join("+") || "sem setor").toBe(podeVerCaminho(quem(setores), caminho));
    }
  });
});
