import { describe, expect, it } from "vitest";
import { getModuleRoute } from "@/lib/module-catalog";
import { areaSpedAtiva, menuDoFiscal, menuSped, MODULOS_SPED, telaAtivaDoFiscal } from "./menu-sped";
import { ABAS_DE_CONTRIBUICOES } from "./sped/contribuicoes";
import { hrefDaAbaDasRegras } from "./sped/regras";

const modulos = [...MODULOS_SPED].map((code) => ({ code, href: getModuleRoute(code)! }));

// O menu do Fiscal no jeito do SPED Generator (04/12/2026, MIG-1056, menu A).
describe("menu do Fiscal no jeito do SPED Generator", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  it("Progresso solto e os grupos na ordem da barra do SPED Generator, com “SPED” no lugar de “Fiscal”", () => {
    const menu = menuDoFiscal(todos);
    expect(menu.progresso).toMatchObject({ label: "Progresso", href: "/sped-fiscal/motor" });
    expect(menu.grupos.map((g) => [g.label, g.telas.map((t) => t.label)])).toEqual([
      ["Dados", ["Importações", "Cobertura", "Documentos", "NFS-e", "Contratos e recibos", "Enviar documentos"]],
      ["SPED", ["Classificação", "Apuração", "Livros fiscais", "De-Para CFOP", "Regras", "DCIP e DIME"]],
      ["Contribuições", ["Ajustes e arquivo", "Fechamento e demonstrativo"]],
      ["Entrega", ["SPED gerados", "O que foi entregue"]],
      ["Operação", ["Executar", "Execuções", "Erros", "Empresas", "Questões fiscais"]],
    ]);
    expect(menu.absorvidos).toEqual(["fiscal_documentos"]);
  });
  it("tira as telas dos módulos desligados e os grupos que ficam vazios", () => {
    const menu = menuDoFiscal([{ code: "fiscal_classificacao" }]);
    expect(menu.progresso).toBeNull();
    expect(menu.grupos.map((g) => [g.label, g.telas.map((t) => t.label)])).toEqual([
      ["Dados", ["Contratos e recibos"]], ["SPED", ["Classificação"]], ["Operação", ["Empresas"]],
    ]);
    expect(menu.absorvidos).toEqual([]);
  });
  it("não aparece em setor sem o SPED, nem leva o Documentos fiscais dele", () => {
    expect(menuDoFiscal([{ code: "fiscal_documentos" }, { code: "bpo_contas_pagar" }])).toEqual({ progresso: null, grupos: [], absorvidos: [] });
  });
  it.each([
    ["/sped-fiscal/apuracao", "", "/sped-fiscal/apuracao"],
    ["/sped-fiscal/apuracao", "vista=livro&empresa=x", "/sped-fiscal/apuracao?vista=livro"],
    ["/sped-fiscal/classificacao", "vista=apoio", "/sped-fiscal/classificacao?vista=apoio"],
    // A aba Gerar arquivo acende "Ajustes e arquivo", que abre na primeira aba (MEL-1132).
    ["/sped-fiscal/gerar", "obrigacao=contribuicoes", "/sped-fiscal/motor/contribuicoes"],
    // O Gerar SPED antigo saiu do Executar (fase 2): só a aba Gerar arquivo ainda aponta para ele.
    ["/sped-fiscal/gerar", "obrigacao=icms_ipi", undefined],
    // A Entrada de XML não é mais o "Enviar documentos" (fase 2): é tela de dentro de Documentos.
    ["/documentos-fiscais/entrada", "", "/documentos-fiscais"],
    ["/documentos-fiscais/abc123", "", "/documentos-fiscais"],
    ["/sped-fiscal/motor/documentos", "", undefined],
    // A Cobertura saiu de Documentos e importações (fase 3): o endereço antigo só redireciona.
    ["/sped-fiscal/motor/documentos", "aba=cobertura", undefined],
    ["/sped-fiscal/motor/operacao", "aba=historico", undefined],
    ["/sped-fiscal/motor/classificacao", "", undefined],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
  // Fase 2 (04/12/2026): Executar, Execuções e Erros são as abas Fila, Execuções e Erros de uma tela só.
  it("Operação leva ao Executar novo, com Execuções e Erros como abas dele, na ordem do SPED Generator", () => {
    const operacao = menuDoFiscal(todos).grupos.find((g) => g.label === "Operação")!;
    expect(operacao.telas.map((t) => [t.label, t.href])).toEqual([
      ["Executar", "/sped-fiscal/executar"],
      ["Execuções", "/sped-fiscal/executar?aba=execucoes"],
      ["Erros", "/sped-fiscal/executar?aba=erros"],
      ["Empresas", "/empresas"],
      ["Questões fiscais", "/sped-fiscal/questoes"],
    ]);
    expect(menuDoFiscal([{ code: "fiscal_painel" }]).grupos.find((g) => g.label === "Operação")?.telas.map((t) => t.label)).toEqual(["Empresas"]);
  });
  // Questões fiscais ganhou tela própria (05/12/2026), depois de Empresas, como na barra do SPED Generator.
  it("Questões fiscais acende na tela dela, com o recorte e o filtro da faixa", () => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, "/sped-fiscal/questoes", new URLSearchParams("raiz=12345678&situacao=bloqueiam"))).toBe("/sped-fiscal/questoes");
  });
  it.each([
    ["/sped-fiscal/executar", "", "/sped-fiscal/executar"],
    ["/sped-fiscal/executar", "aba=fila&empresa=x", "/sped-fiscal/executar"],
    ["/sped-fiscal/executar", "aba=execucoes&competencia=2026-11", "/sped-fiscal/executar?aba=execucoes"],
    ["/sped-fiscal/executar", "aba=erros", "/sped-fiscal/executar?aba=erros"],
    ["/sped-fiscal/motor", "empresa=x", "/sped-fiscal/motor"],
  ])("no Executar e no Progresso, em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
});

// Fase 2 (MIG-1056): Enviar documentos e Importações numa tela só, e Entrega com as abas SPED gerados e O que foi entregue.
describe("Dados e Entrega na fase 2 do SPED do Fiscal", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  const telasDe = (grupo: string, lista = todos) => menuDoFiscal(lista).grupos.find((g) => g.label === grupo)?.telas.map((t) => [t.label, t.href]);
  it("Importações e Enviar documentos abrem a tela nova, cada um na sua aba; Documentos não muda", () => {
    expect(telasDe("Dados")).toEqual([
      ["Importações", "/sped-fiscal/enviar?aba=importacoes"],
      ["Cobertura", "/sped-fiscal/cobertura"],
      ["Documentos", "/documentos-fiscais"],
      ["NFS-e", "/sped-fiscal/nfse"],
      ["Contratos e recibos", "/sped-fiscal/classificacao?vista=apoio"],
      ["Enviar documentos", "/sped-fiscal/enviar"],
    ]);
  });
  it("Enviar documentos é do acervo do SPED, não do Documentos fiscais", () => {
    expect(telasDe("Dados", [{ code: "fiscal_documentos", href: "/documentos-fiscais" }, { code: "fiscal_classificacao", href: "" }])).toEqual([
      ["Documentos", "/documentos-fiscais"], ["Contratos e recibos", "/sped-fiscal/classificacao?vista=apoio"],
    ]);
    expect(telasDe("Dados", [{ code: "fiscal_acervo", href: "" }])?.map(([l]) => l)).toEqual(["Importações", "Cobertura", "NFS-e", "Enviar documentos"]);
  });
  it("Entrega: SPED gerados e O que foi entregue, com o endereço de antes", () => {
    expect(telasDe("Entrega")).toEqual([
      ["SPED gerados", "/sped-fiscal/motor/entregas"],
      ["O que foi entregue", "/sped-fiscal/motor/entregas?aba=entregas"],
    ]);
  });
  it.each([
    ["/sped-fiscal/enviar", "", "/sped-fiscal/enviar"],
    ["/sped-fiscal/enviar", "aba=enviar", "/sped-fiscal/enviar"],
    ["/sped-fiscal/enviar", "aba=importacoes&todas=1", "/sped-fiscal/enviar?aba=importacoes"],
    ["/sped-fiscal/enviar", "aba=recusados&importacao=7", "/sped-fiscal/enviar"],
    ["/sped-fiscal/motor/entregas", "arquivo=12", "/sped-fiscal/motor/entregas"],
    ["/sped-fiscal/motor/entregas", "aba=entregas", "/sped-fiscal/motor/entregas?aba=entregas"],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
});

// Fase 3 (MIG-1056): NFS-e, Cobertura e DCIP e DIME em telas próprias.
describe("NFS-e, Cobertura e DCIP e DIME na fase 3 do SPED do Fiscal", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  const telasDe = (grupo: string, lista = todos) => menuDoFiscal(lista).grupos.find((g) => g.label === grupo)?.telas.map((t) => [t.label, t.href]);
  it("NFS-e entra em Dados depois de Documentos, na ordem do SPED Generator, pelo acervo do SPED", () => {
    expect(telasDe("Dados")?.map(([l]) => l)).toEqual(["Importações", "Cobertura", "Documentos", "NFS-e", "Contratos e recibos", "Enviar documentos"]);
    expect(telasDe("Dados")).toContainEqual(["NFS-e", "/sped-fiscal/nfse"]);
    expect(telasDe("Dados", [{ code: "fiscal_documentos", href: "/documentos-fiscais" }, { code: "fiscal_classificacao", href: "" }])?.map(([l]) => l)).toEqual(["Documentos", "Contratos e recibos"]);
  });
  it("Cobertura e DCIP e DIME levam às telas novas; Contratos e recibos não muda", () => {
    expect(telasDe("Dados")).toContainEqual(["Cobertura", "/sped-fiscal/cobertura"]);
    expect(telasDe("Dados")).toContainEqual(["Contratos e recibos", "/sped-fiscal/classificacao?vista=apoio"]);
    expect(telasDe("SPED")).toEqual([
      ["Classificação", "/sped-fiscal/classificacao"],
      ["Apuração", "/sped-fiscal/apuracao"],
      ["Livros fiscais", "/sped-fiscal/apuracao?vista=livro"],
      ["De-Para CFOP", "/sped-fiscal/regras"],
      ["Regras", "/sped-fiscal/regras?aba=regras"],
      ["DCIP e DIME", "/sped-fiscal/dcip-dime"],
    ]);
    expect(menuSped(modulos, { motor: true }).telas.find((t) => t.label === "DCIP e DIME")?.href).toBe("/sped-fiscal/dcip-dime");
  });
  it.each([
    ["/sped-fiscal/nfse", "", "/sped-fiscal/nfse"],
    ["/sped-fiscal/nfse", "aba=notas&pagina=2", "/sped-fiscal/nfse"],
    ["/sped-fiscal/cobertura", "estab=3&competencia=2026-11", "/sped-fiscal/cobertura"],
    ["/sped-fiscal/dcip-dime", "estab=5", "/sped-fiscal/dcip-dime"],
    ["/sped-fiscal/motor/icms-ipi", "aba=dcip-dime", undefined],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
  });
});

// Fase 4 (MIG-1056): De-Para CFOP e Regras são as abas de uma tela só (desenho B).
describe("De-Para CFOP e Regras na fase 4 do SPED do Fiscal", () => {
  const todos = [...modulos, { code: "fiscal_documentos", href: "/documentos-fiscais" }];
  const telasDe = (lista: readonly { code: string }[]) => menuDoFiscal(lista).grupos.find((g) => g.label === "SPED")?.telas.map((t) => [t.label, t.href]);
  it("entram depois de Livros fiscais, cada uma no endereço da sua aba, com o módulo das configurações", () => {
    expect(telasDe([{ code: "fiscal_configuracoes" }])).toEqual([["De-Para CFOP", hrefDaAbaDasRegras("depara")], ["Regras", hrefDaAbaDasRegras("regras")]]);
    expect(telasDe([{ code: "fiscal_classificacao" }])?.map(([l]) => l)).toEqual(["Classificação"]);
  });
  it.each([
    ["/sped-fiscal/regras", "", "/sped-fiscal/regras"],
    ["/sped-fiscal/regras", "aba=depara", "/sped-fiscal/regras"],
    ["/sped-fiscal/regras", "aba=regras", "/sped-fiscal/regras?aba=regras"],
    ["/sped-fiscal/motor/configuracoes", "aba=regras", undefined],
  ])("em %s?%s acende %s", (pathname, busca, esperado) => {
    const menu = menuDoFiscal(todos);
    const telas = [menu.progresso!, ...menu.grupos.flatMap((g) => g.telas)];
    expect(telaAtivaDoFiscal(telas, pathname, new URLSearchParams(busca))).toBe(esperado);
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
