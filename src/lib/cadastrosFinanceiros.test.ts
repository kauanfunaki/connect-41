import { describe, expect, it } from "vitest";
import { MODULE_ROUTES, MODULOS_DO_MENU_GERAL, ORDEM_DOS_GRUPOS, getModuleDef, getModulesForSector } from "./module-catalog";
import { CAMINHO_DOS_FORNECEDORES } from "./cadastrosNav";
import { artigoDoCaminho } from "./ajuda/artigos";
import { montarMenuDoSetor } from "./menuDoSetor";

// Cadastros financeiros (04/12/2026, MEL-1065, alternativa A): a tela que de
// 21/10/2026 a 04/12/2026 foi "Fornecedores e sacados", na janela Cadastros do
// Geral, volta ao menu do BPO como item solto no fim. O Estoque do Omie sai de
// Relatórios e vira item solto, com um grupo só dele.
describe("Cadastros financeiros e Estoque no menu do BPO", () => {
  it("continua módulo do BPO, no mesmo endereço", () => {
    expect(getModuleDef("bpo_cadastros")?.sectorCode).toBe("bpo");
    expect(getModuleDef("bpo_cadastros")?.label).toBe("Cadastros financeiros");
    expect(MODULE_ROUTES.bpo_cadastros).toBe(CAMINHO_DOS_FORNECEDORES);
  });

  // `MODULOS_DO_MENU_GERAL` é o que tira a tela da lista do setor na lateral.
  it("está no menu do BPO, e não no Geral", () => {
    expect(MODULOS_DO_MENU_GERAL.has("bpo_cadastros")).toBe(false);
  });

  it("os dois são grupo só deles no BPO: viram item solto", () => {
    const telas = getModulesForSector("bpo")
      .filter((m) => !MODULOS_DO_MENU_GERAL.has(m.code))
      .map((m) => ({ code: m.code, label: m.label, href: MODULE_ROUTES[m.code] ?? "" }));
    const blocos = montarMenuDoSetor(telas, undefined, "bpo");
    const bloco = (code: string) => blocos.find((b) => (b.tipo === "solta" ? b.entrada.tela.code === code : b.entradas.some((e) => e.tela.code === code)));
    expect(bloco("bpo_cadastros")?.tipo).toBe("solta");
    expect(bloco("bpo_estoque_omie")?.tipo).toBe("solta");
    expect(getModuleDef("bpo_estoque_omie")?.label).toBe("Estoque do cliente");
    // Nenhuma tela do BPO fica em Relatórios por causa do Estoque.
    expect(blocos.some((b) => b.tipo === "grupo" && b.entradas.some((e) => e.tela.code === "bpo_estoque_omie"))).toBe(false);
  });

  it("Cadastros vem depois dos grupos de uso do BPO, e Estoque logo depois de Relatórios", () => {
    const pos = (g: (typeof ORDEM_DOS_GRUPOS)[number]) => ORDEM_DOS_GRUPOS.indexOf(g);
    expect(pos("Cadastros")).toBeGreaterThan(pos("Relatórios"));
    expect(pos("Estoque")).toBe(pos("Relatórios") + 1);
  });

  it("a ajuda acha o artigo pelo endereço de hoje", () => {
    expect(artigoDoCaminho(CAMINHO_DOS_FORNECEDORES)?.chave).toBe("bpo_cadastros");
  });
});
