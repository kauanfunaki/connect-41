import { describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";
import { MODULE_CATALOG, MODULE_ROUTES, MODULOS_DO_MENU_GERAL } from "@/lib/module-catalog";
import { menuDoFiscal } from "@/lib/fiscal/menu-sped";
import { chaveDoCaminho } from "./caminho";
import { artigoDaChave, artigoDoCaminho } from "./artigos";
import { abreConfiguracoes, modulosDosSetores, modulosQueAPessoaAbre, paresDoInterrogacao, podeLerOArtigo, telasGeraisDaPessoa } from "./acesso";

// BUG-1401: o "?" dava página não encontrada nas telas que são de todos os
// setores, para quem não é do setor dono. Com perfil de um setor, e não a conta
// de administrador, que enxerga todos e esconde o erro.

const estados = MODULE_CATALOG.map((m) => ({ ...m, enabled: true, sectorCodes: [m.sectorCode] }));
const abreDe = (role: UserRole, sectors: string[], chamados = true) => modulosQueAPessoaAbre({ quem: { role, sectors }, estados, chamados });
const le = (chave: string, abre: ReadonlySet<string>) => podeLerOArtigo(artigoDaChave(chave)!, abre);

describe("quem lê o artigo", () => {
  it("as telas de todos os setores, para quem é só de outro", () => {
    const abre = abreDe("SECTOR_USER", ["dp"]);
    for (const c of ["arquivos", "portal_solicitacoes", "atendimento", "helpdesk", "academia", "bpo_senhas", "bpo_manual", "bpo_fluxos"]) expect(le(c, abre), c).toBe(true);
    expect(le("dp2_esocial", abre)).toBe(true);
    expect(le("bpo_contas_pagar", abre)).toBe(false);
  });

  it("os Chamados seguem a regra deles, e a Diretoria não lê o das senhas", () => {
    expect(le("helpdesk", abreDe("SECTOR_USER", ["dp"], false))).toBe(false);
    const diretoria = abreDe("READONLY", []);
    expect(le("bpo_senhas", diretoria)).toBe(false);
    expect(le("bpo_manual", diretoria)).toBe(true);
  });

  it("módulo desligado ou tela escondida: não", () => {
    const quem = { role: "SECTOR_USER" as const, sectors: ["bpo"] };
    expect(le("bpo_dre", modulosQueAPessoaAbre({ quem, estados: estados.map((e) => ({ ...e, enabled: e.code !== "bpo_dre" })), chamados: true }))).toBe(false);
    expect(le("bpo_dre", modulosQueAPessoaAbre({ quem, estados, chamados: true, escondidas: new Set(["bpo_dre"]) }))).toBe(false);
  });

  it("quem abre a tela por qualquer módulo dela lê o artigo do “?”", () => {
    for (const [modulo, rota] of Object.entries(MODULE_ROUTES)) {
      const artigo = artigoDoCaminho(rota);
      if (artigo) expect(podeLerOArtigo(artigo, new Set([modulo])), `${modulo}: ${rota}`).toBe(true);
    }
    // O menu do Fiscal: "Enviar documentos" abre também com Documentos fiscais desligado.
    for (const { code } of MODULE_CATALOG.filter((m) => m.sectorCode === "fiscal")) {
      const menu = menuDoFiscal([{ code }]);
      for (const t of [...(menu.progresso ? [menu.progresso] : []), ...menu.grupos.flatMap((g) => g.telas)]) {
        const artigo = artigoDoCaminho(t.href.split("?")[0]!);
        if (artigo) expect(podeLerOArtigo(artigo, new Set([code])), `${code}: ${t.href}`).toBe(true);
      }
    }
  });
});

describe("o “?” do topo", () => {
  it("leva ao artigo de quem o lê, e à central de quem não lê", () => {
    const doDp = paresDoInterrogacao(abreDe("SECTOR_USER", ["dp"]));
    expect(chaveDoCaminho("/arquivos/pasta-1", doDp)).toBe("arquivos");
    expect(chaveDoCaminho("/apoio/manuais", doDp)).toBe("bpo_manual");
    // Sem cair no artigo de um caminho mais curto.
    expect(chaveDoCaminho("/dre/economica", doDp)).toBeFalsy();
  });

  it("em Execuções, o artigo que fala dela", () => {
    expect(artigoDoCaminho("/sped-fiscal/executar")?.chave).toBe("fiscal_painel");
  });
});

describe("as listas da central e da Ceci", () => {
  it("sem as telas que saíram do menu, e sem repetir as do Geral", () => {
    const codigos = modulosDosSetores(estados, abreDe("ADMIN", [])).map((m) => m.code);
    for (const c of ["societario_minha_area", "controladoria_conversas", "dp2_tabelas", "fiscal_conferencia", "api_leitura"]) expect(codigos, c).not.toContain(c);
    for (const c of MODULOS_DO_MENU_GERAL) expect(codigos, c).not.toContain(c);
    expect(codigos).toContain("dp2_esocial");
  });

  it("Configurações só para quem configura", () => {
    expect(abreConfiguracoes({ role: "SECTOR_USER", sectors: ["dp"] })).toBe(false);
    expect(abreConfiguracoes({ role: "SECTOR_ADMIN", sectors: ["dp"] })).toBe(true);
    const telas = [{ tela: "a" }, { tela: "b", modulo: "arquivos" }, { tela: "c", soQuemConfigura: true }];
    expect(telasGeraisDaPessoa(telas, { abre: new Set(), configura: false }).map((t) => t.tela)).toEqual(["a"]);
    expect(telasGeraisDaPessoa(telas, { abre: new Set(["arquivos"]), configura: true }).map((t) => t.tela)).toEqual(["a", "b", "c"]);
  });
});

vi.mock("@/lib/modules", () => ({ getTenantModuleStates: async () => estados }));

describe("a lista de telas da Ceci", () => {
  it("para quem vê tudo, cabe no teto do resultado: nenhuma tela some", async () => {
    const { FERRAMENTAS_DE_AJUDA, TELAS_GERAIS } = await import("@/lib/ia/ferramentas-ajuda");
    const { MAX_CARACTERES_DO_RESULTADO } = await import("@/lib/ia/laco");
    const listar = FERRAMENTAS_DE_AJUDA.listar_minhas_telas!.executar!;
    const tudo = await listar({}, { tenantId: "t", userId: "u", escopo: { setores: "", telas: [...abreDe("ADMIN", [])].join(","), configura: "1" } });
    expect(JSON.stringify(tudo).length).toBeLessThan(MAX_CARACTERES_DO_RESULTADO);
    expect((tudo as { gerais: unknown[] }).gerais).toHaveLength(TELAS_GERAIS.length);
    // Sem `telas` no recorte, valem os setores, com as telas de todos.
    const doDp = JSON.stringify(await listar({}, { tenantId: "t", userId: "u", escopo: { setores: "dp" } }));
    expect(doDp).toContain("[Arquivos](/arquivos)");
    expect(doDp).toContain("/dp/esocial");
    expect(doDp).not.toContain("/pagar");
    expect(doDp).not.toContain("[Configurações](/admin)");
  });
});
