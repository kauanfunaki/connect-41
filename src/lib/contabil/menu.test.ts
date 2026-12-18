import { describe, expect, it, vi } from "vitest";
import { getModuleRoute, MODULE_CATALOG } from "@/lib/module-catalog";
import { artigoDoCaminho } from "@/lib/ajuda/artigos";
import { podeLerOArtigo } from "@/lib/ajuda/acesso";

// Uma tela de Relatórios do Contábil que ainda não existe (a "Balancete e razão da Domínio" vem de outra branch).
vi.mock("@/lib/module-catalog", async (original) => {
  const real = await original<typeof import("@/lib/module-catalog")>();
  const nova = { code: "contabil_relatorio_teste", label: "Relatório de teste", sectorCode: "contabil", description: "", defaultEnabled: false, icon: "FileSpreadsheet", group: "Relatórios" } as const;
  return { ...real, getModuleDef: (code: string) => (code === nova.code ? nova : real.getModuleDef(code)) };
});
import { CAMINHO_DO_SPED_CONTABIL, comRecorteDoContabil, HREF_DAS_CONTRIBUICOES, HREF_DOS_LANCAMENTOS, menuDoContabil, telaAtivaDoContabil, telasDoContabil, telasDoContabilNaBusca } from "./menu";

const modulo = (code: string) => ({ code, label: MODULE_CATALOG.find((m) => m.code === code)?.label, href: getModuleRoute(code) });
const TODOS = ["contabil_core", "contabil_sped", "contabil_revisao", "contabil_planejamento"].map(modulo);
const busca = (q: string) => new URLSearchParams(q);
const rotulos = (menu: ReturnType<typeof menuDoContabil>) => menu.grupos.map((g) => [g.label, g.telas.map((t) => t.label)]);

// O menu do Contábil por rotina (18/12/2026, MEL-1466).
describe("menu do Contábil por rotina", () => {
  it("com tudo ligado: o Core solto e os quatro grupos da rotina", () => {
    const menu = menuDoContabil("contabil", TODOS, { podeGerirObrigacoes: true });
    expect(menu.core).toMatchObject({ label: "Contábil Core", href: "/contabil-core" });
    expect(rotulos(menu)).toEqual([
      ["Rotina do mês", ["Importações e extrato", "NEO", "Comprovantes", "Cartões"]],
      ["Lançamentos Domínio", ["O que sobe e o que não sobe", "Pendências", "De-para contábil", "Relatório de lançamentos", "Pagamentos sem nota", "Saídas", "Geração em lote"]],
      ["Conciliação", ["Conciliação bancária", "Fornecedores (ConcilPro)"]],
      ["Relatórios", ["Balancete", "DRE", "Revisão do fechamento"]],
      ["Obrigações", ["SPED Contribuições", "Prazos das obrigações", "Modelos de obrigação"]],
    ]);
    // O Planejamento tributário segue no menu comum do setor.
    expect(menu.absorvidos).toEqual(["contabil_core", "contabil_sped", "contabil_revisao"]);
  });

  it("cada entrada do Core leva à aba dela", () => {
    const telas = Object.fromEntries(menuDoContabil("contabil", TODOS).grupos.flatMap((g) => g.telas).map((t) => [t.label, t.href]));
    expect(telas).toMatchObject({
      "Importações e extrato": "/contabil-core?aba=importacoes",
      NEO: "/contabil-core?aba=neo",
      Comprovantes: "/contabil-core?aba=comprovantes",
      Cartões: "/contabil-core?aba=cartoes",
      "O que sobe e o que não sobe": "/sped-contabil?aba=lancamentos&secao=entradas",
      "De-para contábil": "/sped-contabil?aba=lancamentos&secao=regras",
      "Geração em lote": "/sped-contabil?aba=lancamentos&secao=lote",
      "Conciliação bancária": "/contabil-core?aba=conciliacao",
      "Fornecedores (ConcilPro)": "/contabil-core?aba=conciliacao&vista=fornecedores",
      Balancete: "/contabil-core?aba=relatorios&vista=balancete",
      DRE: "/contabil-core?aba=relatorios",
      "Revisão do fechamento": "/revisao-contabil",
      "SPED Contribuições": "/sped-contabil?aba=contribuicoes&secao=gerar",
    });
  });

  it("com o Core desligado (até a virada), ficam o SPED Contábil, a Revisão e as obrigações", () => {
    const menu = menuDoContabil("contabil", ["contabil_sped", "contabil_revisao"].map(modulo));
    expect(menu.core).toBeNull();
    expect(rotulos(menu)).toEqual([
      ["Lançamentos Domínio", ["O que sobe e o que não sobe", "Pendências", "De-para contábil", "Relatório de lançamentos", "Pagamentos sem nota", "Saídas", "Geração em lote"]],
      ["Relatórios", ["Revisão do fechamento"]],
      ["Obrigações", ["SPED Contribuições", "Prazos das obrigações"]],
    ]);
    expect(menu.absorvidos).toEqual(["contabil_sped", "contabil_revisao"]);
  });

  it("o razão próprio: Lançamentos contábeis na Rotina do mês e Razão e saldos em Relatórios", () => {
    const menu = menuDoContabil("contabil", [...TODOS, modulo("contabil_lancamentos"), modulo("contabil_razao")]);
    const grupo = (nome: string) => menu.grupos.find((g) => g.label === nome)?.telas ?? [];
    expect(grupo("Rotina do mês").map((x) => x.label)).toContain("Lançamentos contábeis");
    expect(grupo("Rotina do mês").find((x) => x.label === "Lançamentos contábeis")).toMatchObject({ href: "/contabil/lancamentos", prefixo: true });
    expect(grupo("Relatórios").find((x) => x.label === "Razão e saldos")).toMatchObject({ href: "/contabil/razao", prefixo: true });
    expect(menu.absorvidos).toEqual(expect.arrayContaining(["contabil_lancamentos", "contabil_razao"]));
    // Só os lançamentos ligados já trazem o menu do Contábil.
    expect(rotulos(menuDoContabil("contabil", [modulo("contabil_lancamentos")]))[0]).toEqual(["Rotina do mês", ["Lançamentos contábeis"]]);
  });

  it("os modelos de obrigação só para quem gere", () => {
    const labels = (pode: boolean) => menuDoContabil("contabil", TODOS, { podeGerirObrigacoes: pode }).grupos.flatMap((g) => g.telas.map((t) => t.label));
    expect(labels(false)).not.toContain("Modelos de obrigação");
    expect(labels(true)).toContain("Modelos de obrigação");
  });

  it("fora do Contábil (o BPO com o Core compartilhado) ou sem módulo do menu: o menu de sempre", () => {
    expect(menuDoContabil("bpo", TODOS)).toEqual({ core: null, grupos: [], absorvidos: [] });
    expect(menuDoContabil(null, TODOS)).toEqual({ core: null, grupos: [], absorvidos: [] });
    expect(menuDoContabil("contabil", [modulo("contabil_planejamento")])).toEqual({ core: null, grupos: [], absorvidos: [] });
  });

  it("tela nova do Contábil com o grupo Relatórios no catálogo entra em Relatórios (a Balancete e razão da Domínio, quando vier)", () => {
    const nova = { code: "contabil_relatorio_teste", label: "Relatório de teste", href: "/relatorio-de-teste" };
    const menu = menuDoContabil("contabil", [...TODOS, nova]);
    expect(menu.grupos.find((g) => g.label === "Relatórios")?.telas.map((t) => [t.label, t.href])).toEqual([
      ["Balancete", "/contabil-core?aba=relatorios&vista=balancete"],
      ["DRE", "/contabil-core?aba=relatorios"],
      ["Revisão do fechamento", "/revisao-contabil"],
      ["Relatório de teste", "/relatorio-de-teste"],
    ]);
    expect(menu.absorvidos).toContain("contabil_relatorio_teste");
    // O Planejamento é de Apuração: fica no menu comum.
    expect(menu.absorvidos).not.toContain("contabil_planejamento");
  });

  it("acende a entrada da aba aberta; as abas sem entrada acendem o Contábil Core", () => {
    const menu = menuDoContabil("contabil", TODOS);
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=extrato&empresa=e1"))).toBe("/contabil-core?aba=importacoes");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=neo&vista=erros"))).toBe("/contabil-core?aba=neo");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=conciliacao&vista=fornecedores"))).toBe("/contabil-core?aba=conciliacao&vista=fornecedores");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=conciliacao&vista=sispag"))).toBe("/contabil-core?aba=conciliacao");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=relatorios&vista=balancete"))).toBe("/contabil-core?aba=relatorios&vista=balancete");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=relatorios"))).toBe("/contabil-core?aba=relatorios");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca("aba=regras"))).toBe("/contabil-core");
    expect(telaAtivaDoContabil(menu, "/contabil-core", busca(""))).toBe("/contabil-core");
    expect(telaAtivaDoContabil(menu, "/revisao-contabil/empresa-1", busca(""))).toBe("/revisao-contabil");
  });

  it("no SPED Contábil, Contribuições ou o passo dos Lançamentos Domínio da seção aberta", () => {
    const menu = menuDoContabil("contabil", TODOS);
    expect(telaAtivaDoContabil(menu, "/sped-contabil", busca("aba=contribuicoes&secao=apuracao"))).toBe(HREF_DAS_CONTRIBUICOES);
    expect(telaAtivaDoContabil(menu, "/sped-contabil", busca("secao=regras"))).toBe("/sped-contabil?aba=lancamentos&secao=regras");
    // Uma aba de dentro acende o passo dela (Plano e contas é do De-para contábil).
    expect(telaAtivaDoContabil(menu, "/sped-contabil", busca("secao=configuracao"))).toBe("/sped-contabil?aba=lancamentos&secao=regras");
    expect(telaAtivaDoContabil(menu, "/sped-contabil", busca("secao=dominio"))).toBe(HREF_DOS_LANCAMENTOS);
    expect(telaAtivaDoContabil(menu, "/sped-contabil", busca(""))).toBe(HREF_DOS_LANCAMENTOS);
    expect(telaAtivaDoContabil(menu, "/agenda", busca(""))).toBeUndefined();
  });

  it("leva a empresa e o mês escolhidos nas telas do Core e do SPED Contábil", () => {
    const params = busca("empresa=e1&mes=2026-11&aba=neo");
    expect(comRecorteDoContabil("/contabil-core?aba=importacoes", params)).toBe("/contabil-core?aba=importacoes&empresa=e1&mes=2026-11");
    expect(comRecorteDoContabil(HREF_DOS_LANCAMENTOS, params)).toBe("/sped-contabil?aba=lancamentos&secao=entradas&empresa=e1&mes=2026-11");
    expect(comRecorteDoContabil("/revisao-contabil", params)).toBe("/revisao-contabil");
    expect(comRecorteDoContabil("/contabil-core", busca(""))).toBe("/contabil-core");
  });

  it("quem abre a tela pelo módulo dela lê o artigo do “?”", () => {
    for (const { code } of TODOS) {
      const menu = menuDoContabil("contabil", [modulo(code)], { podeGerirObrigacoes: true });
      for (const t of [...(menu.core ? [menu.core] : []), ...menu.grupos.flatMap((g) => g.telas)]) {
        if (t.href.startsWith("/agenda") || t.href.startsWith("/admin/")) continue;
        const artigo = artigoDoCaminho(t.href.split("?")[0]!);
        if (artigo) expect(podeLerOArtigo(artigo, new Set([code])), `${code}: ${t.href}`).toBe(true);
      }
    }
  });
});

// Os passos fora do menu do Contábil: o menu comum (módulo compartilhado) e a busca (MIG-1085).
describe("passos dos Lançamentos Domínio fora do menu do Contábil", () => {
  it("cada passo tem endereço próprio e leva a empresa e o mês escolhidos", () => {
    const { passos, contribuicoes } = telasDoContabil(CAMINHO_DO_SPED_CONTABIL, busca("empresa=e1&mes=2026-11&secao=regras"));
    expect(passos.map((p) => p.label)).toEqual(["O que sobe e o que não sobe", "Pendências", "De-para contábil", "Relatório de lançamentos", "Pagamentos sem nota", "Saídas", "Geração em lote"]);
    expect(new Set(passos.map((p) => p.href)).size).toBe(7);
    expect(passos[2].href).toBe("/sped-contabil?aba=lancamentos&secao=regras&empresa=e1&mes=2026-11");
    expect(passos.filter((p) => p.ativa).map((p) => p.chave)).toEqual(["depara"]);
    expect(contribuicoes).toMatchObject({ label: "SPED Contribuições", ativa: false });
  });

  it("acende o SPED Contribuições na aba dele, e nada fora do /sped-contabil", () => {
    expect(telasDoContabil(CAMINHO_DO_SPED_CONTABIL, busca("aba=contribuicoes&secao=gerar")).contribuicoes.ativa).toBe(true);
    const fora = telasDoContabil("/inicio", busca(""));
    expect(fora.passos.some((p) => p.ativa) || fora.contribuicoes.ativa).toBe(false);
  });

  it("entra na busca com o nome de cada passo", () => {
    const telas = telasDoContabilNaBusca("Contábil");
    expect(telas).toHaveLength(8);
    expect(telas.map((t) => t.label)).toContain("Geração em lote");
    expect(telas.every((t) => t.code === "contabil_sped" && t.setor === "Contábil")).toBe(true);
  });
});
