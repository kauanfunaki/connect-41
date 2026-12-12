import { describe, expect, it } from "vitest";
import { filtroDeQuemVeAsListas } from "./quemVe";
import { listasDoCaminho, podeVerCaminho } from "./regras";
import type { PastaDoDrive } from "./regras";

// O aviso de vencimento vai para quem vê a pasta (MIG-1120, passo B): o
// filtro no banco precisa ser a mesma régua da tela.

const pasta = (id: string, parentId: string | null, setores: string[]): PastaDoDrive => ({
  id, name: id, parentId, companyId: "emp", setores, systemKey: null, sharedWithPortal: false, deletedAt: null,
});

/** O filtro aplicado a uma pessoa de mentira: o que o banco faria com o `where`. */
function passa(filtro: ReturnType<typeof filtroDeQuemVeAsListas>, setoresDaPessoa: string[], ativa = true) {
  return (
    ativa === filtro.active &&
    filtro.AND.every((condicao) => condicao.sectors.some.sectorCode.in.some((s) => setoresDaPessoa.includes(s)))
  );
}

describe("filtroDeQuemVeAsListas", () => {
  it("uma condição por lista do caminho, só pessoas ativas do escritório", () => {
    expect(filtroDeQuemVeAsListas("t", [["controladoria", "societario"], ["fiscal"]])).toEqual({
      tenantId: "t",
      active: true,
      AND: [
        { sectors: { some: { sectorCode: { in: ["controladoria", "societario"] } } } },
        { sectors: { some: { sectorCode: { in: ["fiscal"] } } } },
      ],
    });
  });

  it("caminho sem lista não restringe por setor", () => {
    expect(filtroDeQuemVeAsListas("t", []).AND).toEqual([]);
  });

  it("dá o mesmo resultado que a régua da tela, pessoa a pessoa", () => {
    // Contrato com a 41 (Controladoria e Societário) › Débitos (Societário e Fiscal)
    const caminho = [pasta("contrato", null, ["controladoria", "societario"]), pasta("debitos", "contrato", ["societario", "fiscal"])];
    const filtro = filtroDeQuemVeAsListas("t", listasDoCaminho(caminho));
    const quem = (setores: string[]) => ({ role: "ANALYST", sectors: setores }) as unknown as Parameters<typeof podeVerCaminho>[0];
    for (const setores of [["societario"], ["controladoria"], ["fiscal"], ["controladoria", "fiscal"], ["dp"], []]) {
      expect(passa(filtro, setores), setores.join("+") || "sem setor").toBe(podeVerCaminho(quem(setores), caminho));
    }
  });

  it("pessoa inativa nunca passa", () => {
    expect(passa(filtroDeQuemVeAsListas("t", [["fiscal"]]), ["fiscal"], false)).toBe(false);
  });
});
