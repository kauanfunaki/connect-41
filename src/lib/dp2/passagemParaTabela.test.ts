import { describe, expect, it } from "vitest";
import { passagemParaTabela, type RubricaExistente } from "./passagemParaTabela";
import { CODIGOS_DA_TABELA, RUBRICAS_PADRAO, rubricasQueFaltam } from "./rubricas";
import { TABELA_DE_RUBRICAS_DO_ESOCIAL } from "./esocial/tabelaDeRubricas";

const antiga = (codigo: string, nome: string, papel: string | null): RubricaExistente => ({ id: `id-${codigo}`, codigo, nome, papel });

describe("lista padrão pela tabela do eSocial (MEL-1422)", () => {
  it("traz as 188 rubricas vigentes, com natureza e incidências do eSocial", () => {
    expect(TABELA_DE_RUBRICAS_DO_ESOCIAL).toHaveLength(188);
    const daTabela = RUBRICAS_PADRAO.filter((r) => CODIGOS_DA_TABELA.has(r.codigo));
    expect(daTabela).toHaveLength(188);
    for (const r of daTabela) {
      expect(r.naturezaEsocial).toMatch(/^\d{4}$/);
      expect([r.codIncCP, r.codIncIRRF, r.codIncFGTS].every((c) => /^\d{2}$/.test(c ?? ""))).toBe(true);
    }
  });

  it("liga os papéis do motor à rubrica equivalente da tabela", () => {
    const porPapel = (p: string) => RUBRICAS_PADRAO.find((r) => r.papel === p)!;
    expect(porPapel("SALARIO")).toMatchObject({ codigo: "1000", nome: "Salário", naturezaEsocial: "1000", incideInss: true, incideFgts: true, incideIrrf: true });
    expect(porPapel("HE50")).toMatchObject({ codigo: "1100", lancamento: "HORAS", mediaFerias: true });
    expect(porPapel("INSS")).toMatchObject({ codigo: "5180", codIncCP: "31", incideInss: false });
    expect(porPapel("CONSIGNADO")).toMatchObject({ codigo: "9700", naturezaEsocial: "9253" });
    // Sem equivalente na tabela: fica com o código do Connect.
    expect(porPapel("FGTS")).toMatchObject({ codigo: "090", naturezaEsocial: null });
    expect(new Set(RUBRICAS_PADRAO.map((r) => r.codigo)).size).toBe(RUBRICAS_PADRAO.length);
  });

  it("as livres da tabela somam no mês pelas incidências mensais e entram na média pela repercussão", () => {
    const comissoes = RUBRICAS_PADRAO.find((r) => r.codigo === "1020")!;
    expect(comissoes).toMatchObject({ papel: null, tipo: "PROVENTO", incideInss: true, incideFgts: true, incideIrrf: true, mediaFerias: true, mediaDecimo: true, mediaRescisao: true });
    const premios = RUBRICAS_PADRAO.find((r) => r.codigo === "1430")!;
    expect(premios).toMatchObject({ incideInss: false, incideFgts: false, incideIrrf: true, mediaFerias: false });
  });

  it("escritório novo ganha a lista inteira; quem já tem não passa de novo", () => {
    expect(rubricasQueFaltam([])).toHaveLength(RUBRICAS_PADRAO.length);
    expect(passagemParaTabela([])).toBeNull();
    expect(passagemParaTabela([antiga("1000", "Salário", "SALARIO")])).toBeNull();
  });

  it("escritório com a lista antiga: o papel vai para a rubrica da tabela, as livres entram e as antigas livres são candidatas a sair", () => {
    const existentes = [
      antiga("001", "Salário", "SALARIO"),
      antiga("002", "Horas extras 50%", "HE50"),
      antiga("090", "FGTS do mês", "FGTS"),
      antiga("009", "Comissões", null),
      antiga("120", "Comissão do gerente", null),
    ];
    const p = passagemParaTabela(existentes)!;
    expect(p.trocas.map((t) => [t.antigaId, t.nova.codigo, t.nova.papel])).toEqual([
      ["id-001", "1000", "SALARIO"],
      ["id-002", "1100", "HE50"],
    ]);
    expect(p.livres.some((r) => r.codigo === "1020")).toBe(true);
    expect(p.livres.every((r) => r.papel === null)).toBe(true);
    expect(p.antigasLivres).toEqual(["id-009"]);
  });
});
