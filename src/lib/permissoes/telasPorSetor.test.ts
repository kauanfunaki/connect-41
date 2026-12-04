import { describe, expect, it } from "vitest";
import { telasPorSetor, type ModuloParaMatriz } from "./telasPorSetor";

const SETORES = ["bpo", "fiscal", "dp"];

const modulo = (m: Partial<ModuloParaMatriz> & { code: string }): ModuloParaMatriz => ({
  label: m.code,
  enabled: true,
  sectorCode: "bpo",
  sectorCodes: [m.sectorCode ?? "bpo"],
  ...m,
});

describe("telas por setor", () => {
  it("o dono, os setores a mais e quem não tem a tela", () => {
    const [linha] = telasPorSetor([modulo({ code: "bpo_dre", sectorCode: "bpo", sectorCodes: ["bpo", "fiscal"] })], SETORES);
    expect(linha!.celulas).toEqual({ bpo: "dono", fiscal: "compartilhada", dp: "nenhum" });
  });

  it("só as telas ligadas, em ordem alfabética", () => {
    const linhas = telasPorSetor(
      [modulo({ code: "b", label: "Zeta" }), modulo({ code: "c", label: "Desligada", enabled: false }), modulo({ code: "a", label: "Alfa" })],
      SETORES,
    );
    expect(linhas.map((l) => l.label)).toEqual(["Alfa", "Zeta"]);
  });

  it("tela do menu Geral aparece para os outros setores, menos onde está escondida", () => {
    const [linha] = telasPorSetor(
      [modulo({ code: "portal_solicitacoes", sectorCode: "bpo", sectorCodes: ["bpo"] })],
      SETORES,
      { dp: ["solicitacoes"] },
    );
    expect(linha!.celulas).toEqual({ bpo: "dono", fiscal: "geral", dp: "nenhum" });
  });

  // Cadastros financeiros (era Fornecedores e sacados) é tela do BPO desde 04/12/2026 (MEL-1065).
  it("Cadastros financeiros só chega ao setor dono", () => {
    const [linha] = telasPorSetor([modulo({ code: "bpo_cadastros", sectorCode: "bpo", sectorCodes: ["bpo"] })], SETORES);
    expect(linha!.celulas).toEqual({ bpo: "dono", fiscal: "nenhum", dp: "nenhum" });
  });
});
