import { describe, expect, it } from "vitest";
import { getModuleRoute } from "@/lib/module-catalog";
import { areaSpedAtiva, menuDoFiscal, menuSped, MODULOS_SPED, telaAtivaDoFiscal } from "./menu-sped";
import { ABAS_DE_CONTRIBUICOES } from "./sped/contribuicoes";
import { hrefDaAbaDasRegras } from "./sped/regras";

const modulos = [...MODULOS_SPED].map((code) => ({ code, href: getModuleRoute(code)! }));

// O menu do Fiscal no jeito do SPED Generator (04/12/2026, MIG-1056) e, desde 06/12/2026, com
// uma entrada por tela (MEL-1132, seção 1 A): tela com abas tem uma entrada só.
describe("menu do Fiscal: uma entrada por tela", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  it("Progresso solto e 10 entradas em Dados, SPED, Contribuições e Operação", () => {
    const menu = menuDoFiscal(todos);
    expect(menu.progresso).toMatchObject({ label: "Progresso", href: "/sped-fiscal/motor" });
    expect(menu.grupos.map((g) => [g.label, g.telas.map((t) => t.label)])).toEqual([
      ["Dados", ["Documentos", "Enviar documentos"]],
      ["SPED", ["Classificação", "Apuração e livros", "Regras e De-Para", "DCIP e DIME", "SPED gerados"]],
      ["Contribuições", ["Ajustes e arquivo", "Fechamento e demonstrativo"]],
      ["Operação", ["Execuções"]],
    ]);
    expect(menu.absorvidos).toEqual(["fiscal_documentos"]);
  });
  it("cada entrada leva à tela, sem aba no endereço", () => {
    const menu = menuDoFiscal(todos);
    expect(Object.fromEntries(menu.grupos.flatMap((g) => g.telas).map((t) => [t.label, t.href]))).toEqual({
      "Documentos": "/documentos-fiscais",
      "Enviar documentos": "/sped-fiscal/enviar",
      "Classificação": "/sped-fiscal/classificacao",
      "Apuração e livros": "/sped-fiscal/apuracao",
      "Regras e De-Para": "/sped-fiscal/regras",
      "DCIP e DIME": "/sped-fiscal/dcip-dime",
      "SPED gerados": "/sped-fiscal/motor/entregas",
      "Ajustes e arquivo": "/sped-fiscal/motor/contribuicoes",
      "Fechamento e demonstrativo": "/sped-fiscal/fechamento",
      "Execuções": "/sped-fiscal/executar",
    });
  });
  it("Empresas, Questões fiscais, Cobertura e as abas soltas saíram do menu", () => {
    const rotulos = menuDoFiscal(todos).grupos.flatMap((g) => g.telas.map((t) => t.label));
    for (const fora of ["Empresas", "Questões fiscais", "Cobertura", "Importações", "NFS-e", "Contratos e recibos", "Livros fiscais", "De-Para CFOP", "Regras", "O que foi entregue", "Executar", "Erros"]) expect(rotulos).not.toContain(fora);
  });
  it("tira as telas dos módulos desligados e os grupos que ficam vazios", () => {
    const menu = menuDoFiscal([{ code: "fiscal_classificacao" }]);
    expect(menu.progresso).toBeNull();
    expect(menu.grupos.map((g) => [g.label, g.telas.map((t) => [t.label, t.href])])).toEqual([
      ["Dados", [["Documentos", "/documentos-fiscais?aba=contratos"]]],
      ["SPED", [["Classificação", "/sped-fiscal/classificacao"]]],
    ]);
    expect(menu.absorvidos).toEqual([]);
  });
  it("Documentos abre na primeira aba que a pessoa tem; Enviar documentos é do acervo ou do Documentos", () => {
    const dados = (lista: readonly { code: string }[]) => menuDoFiscal(lista).grupos.find((g) => g.label === "Dados")?.telas.map((t) => [t.label, t.href]);
    expect(dados([{ code: "fiscal_acervo" }])).toEqual([["Documentos", "/documentos-fiscais?aba=nfse"], ["Enviar documentos", "/sped-fiscal/enviar"]]);
    expect(dados([{ code: "fiscal_documentos" }, { code: "fiscal_painel" }])).toEqual([["Documentos", "/documentos-fiscais"], ["Enviar documentos", "/sped-fiscal/enviar"]]);
  });
  it("não aparece em setor sem o SPED, nem leva o Documentos fiscais dele", () => {
    expect(menuDoFiscal([{ code: "fiscal_documentos" }, { code: "bpo_contas_pagar" }])).toEqual({ progresso: null, grupos: [], absorvidos: [] });
  });
  it.each([
    ["/sped-fiscal/motor", "competencia=2026-11", "/sped-fiscal/motor"],
    ["/documentos-fiscais", "", "/documentos-fiscais"],
    ["/documentos-fiscais", "aba=nfse&raiz=11222333", "/documentos-fiscais"],
    ["/documentos-fiscais", "aba=contratos", "/documentos-fiscais"],
    ["/documentos-fiscais/abc123", "", "/documentos-fiscais"],
    ["/sped-fiscal/enviar", "aba=importacoes", "/sped-fiscal/enviar"],
    ["/sped-fiscal/enviar", "aba=recusados", "/sped-fiscal/enviar"],
    ["/sped-fiscal/apuracao", "", "/sped-fiscal/apuracao"],
    ["/sped-fiscal/apuracao", "vista=livro&empresa=x", "/sped-fiscal/apuracao"],
    ["/sped-fiscal/classificacao", "", "/sped-fiscal/classificacao"],
    ["/sped-fiscal/regras", "aba=regras", "/sped-fiscal/regras"],
    ["/sped-fiscal/motor/entregas", "aba=entregas", "/sped-fiscal/motor/entregas"],
    ["/sped-fiscal/executar", "aba=erros", "/sped-fiscal/executar"],
    ["/sped-fiscal/executar", "aba=execucoes&competencia=2026-11", "/sped-fiscal/executar"],
    ["/sped-fiscal/dcip-dime", "", "/sped-fiscal/dcip-dime"],
    // A aba Gerar arquivo acende "Ajustes e arquivo", que abre na primeira aba (MEL-1132).
    ["/sped-fiscal/gerar", "obrigacao=contribuicoes", "/sped-fiscal/motor/contribuicoes"],
    // O Gerar SPED antigo saiu do Executar (fase 2): só a aba Gerar arquivo ainda aponta para ele.
    ["/sped-fiscal/gerar", "obrigacao=icms_ipi", undefined],
    ["/sped-fiscal/motor/documentos", "", undefined],
    ["/sped-fiscal/motor/operacao", "aba=historico", undefined],
    ["/sped-fiscal/motor/classificacao", "", undefined],
    ["/empresas/abc", "", undefined],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
  it("o De-Para continua sendo a aba padrão das Regras", () => {
    expect(hrefDaAbaDasRegras("depara")).toBe("/sped-fiscal/regras");
  });
});

describe("menu compacto do SPED", () => {
  it("reúne somente os cinco acessos fiscais solicitados", () => {
    expect(menuSped(modulos).telas.map((t) => t.label)).toEqual([
      "Classificação", "Apuração", "De-Para CFOP", "Regras", "DCIP e DIME",
    ]);
    expect(menuSped(modulos).href).toBe("/sped-fiscal");
    expect(menuSped(modulos).laterais.map((t) => [t.label, t.href])).toEqual([["Classificação", "/sped-fiscal/classificacao"], ["Apuração", "/sped-fiscal/apuracao"], ["Fechamento", "/sped-fiscal/fechamento"], ["Gerar SPED", "/sped-fiscal/gerar"]]);
  });
  // No motor, só telas com fonte; Empresas é a entrada de Configurações (26/10/2026).
  it("no modo motor, não oferece telas sem fonte e leva às empresas", () => {
    expect(menuSped(modulos, { motor: true }).telas.map((t) => [t.label, t.href])).toEqual([
      ["Classificação", "/sped-fiscal/motor/classificacao"], ["Apuração", "/sped-fiscal/motor/icms-ipi"], ["Empresas", "/sped-fiscal/motor/configuracoes"], ["DCIP e DIME", "/sped-fiscal/dcip-dime"],
    ]);
  });
  it("leva ao painel mesmo sem as telas principais", () => {
    const menu = menuSped([{ code: "fiscal_painel", href: "/sped-fiscal/motor" }]);
    expect(menu.laterais.map((t) => [t.label, t.href])).toEqual([["Painel", "/sped-fiscal/motor"]]);
  });
  it("remove os acessos desligados e usa uma entrada habilitada", () => {
    const menu = menuSped([{ code: "fiscal_contribuicoes", href: "/sped-fiscal/motor/contribuicoes" }]);
    expect(menu.href).toBe("/sped-fiscal");
    expect(menu.telas.map((t) => [t.label, t.href])).toEqual([["Apuração", "/sped-fiscal/motor/contribuicoes"]]);
    expect(menuSped([])).toEqual({ href: undefined, telas: [], laterais: [] });
  });
  it("separa entregas e execução mesmo sem os módulos do SPED principal", () => {
    const menu = menuSped([{ code: "fiscal_entregas", href: "/sped-fiscal/motor/entregas" }]);
    expect(menu.href).toBeUndefined();
    expect(menu.laterais.map((t) => t.label)).toEqual(["SPED gerados"]);
  });
  // Gerar SPED é uma das quatro etapas: só o Executar já abre o SPED (29/10/2026).
  it("leva às etapas do SPED com qualquer um dos módulos delas", () => {
    const menu = menuSped([{ code: "fiscal_operacao", href: "/sped-fiscal/motor/operacao" }]);
    expect(menu.href).toBe("/sped-fiscal");
    expect(menu.laterais.map((t) => [t.label, t.area])).toEqual([["Gerar SPED", "Gerar SPED"]]);
  });
  it.each([["/sped-fiscal/motor", "Painel"], ["/sped-fiscal/motor/documentos", "Outras"], ["/sped-fiscal/motor/conferencia", "Outras"], ["/sped-fiscal/classificacao", "Classificação"], ["/sped-fiscal/gerar", "Gerar SPED"], ["/sped-fiscal", "SPED"], ["/sped-fiscal/motor/classificacao", "SPED"], ["/sped-fiscal/motor/icms-ipi", "SPED"], ["/sped-fiscal/motor/configuracoes", "SPED"], ["/sped-fiscal/motor/contribuicoes", "SPED"], ["/sped-fiscal/motor/entregas", "SPED gerados"], ["/sped-fiscal/motor/operacao", "Executar"], ["/autorizacoes", undefined]])("marca somente a área correspondente a %s", (path, area) => {
    expect(areaSpedAtiva(path)).toBe(area);
  });
  it("não absorve autorizações nem módulos de outros setores", () => {
    expect(menuSped([{ code: "fiscal_autorizacoes", href: "/autorizacoes" }]).href).toBeUndefined();
    expect(MODULOS_SPED.has("bpo_contas_pagar")).toBe(false);
  });
});

// Fase 3 (MIG-1056): Contribuições em abas. Desde 06/12/2026 (MEL-1132, seção 4 A), duas telas:
// cada item abre a primeira aba que a pessoa tem.
describe("Contribuições em duas telas no menu do Fiscal", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  const telasDe = (lista: readonly { code: string }[]) => menuDoFiscal(lista).grupos.find((g) => g.label === "Contribuições")?.telas.map((t) => [t.label, t.href]);
  it("dois itens, cada um no endereço da primeira aba da tela", () => {
    expect(telasDe(todos)).toEqual([
      ["Ajustes e arquivo", "/sped-fiscal/motor/contribuicoes"],
      ["Fechamento e demonstrativo", "/sped-fiscal/fechamento"],
    ]);
    expect(ABAS_DE_CONTRIBUICOES.map((a) => a.href)).toContain("/sped-fiscal/gerar?obrigacao=contribuicoes");
  });
  it("sem o módulo da primeira aba, o item abre a outra", () => {
    expect(telasDe([{ code: "fiscal_contribuicoes" }])).toEqual([
      ["Ajustes e arquivo", "/sped-fiscal/motor/contribuicoes"],
      ["Fechamento e demonstrativo", "/sped-fiscal/motor/contribuicoes?aba=demonstrativo"],
    ]);
    expect(telasDe([{ code: "fiscal_fechamento" }])).toEqual([["Fechamento e demonstrativo", "/sped-fiscal/fechamento"]]);
    expect(telasDe([{ code: "fiscal_operacao" }])).toEqual([["Ajustes e arquivo", "/sped-fiscal/gerar?obrigacao=contribuicoes"]]);
  });
  it.each([
    ["/sped-fiscal/motor/contribuicoes", "raiz=11222333&competencia=2026-11", "/sped-fiscal/motor/contribuicoes"],
    ["/sped-fiscal/motor/contribuicoes", "aba=decisoes", "/sped-fiscal/motor/contribuicoes"],
    ["/sped-fiscal/motor/contribuicoes", "aba=demonstrativo&raiz=11222333", "/sped-fiscal/fechamento"],
    ["/sped-fiscal/fechamento", "empresa=x&vista=pagamentos", "/sped-fiscal/fechamento"],
    ["/sped-fiscal/gerar", "obrigacao=contribuicoes&competencia=2026-10", "/sped-fiscal/motor/contribuicoes"],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
});
