import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { acessoAEmissao } from "./acessoEmissao";
import { acessoAGravarNoOmie, recusaDaGravacao } from "./permissaoDeGravacao";
import { caminhoDaAcao, ACOES_QUE_GRAVAM_NO_OMIE, MOTIVO_DO_OMIE } from "./virada";

// Quem grava no Omie (08/12/2026, MEL-1150 fase 1, módulo 1), com perfil
// simulado — a conta do Kauan é administradora e vê tudo.
function ctx(role: AuthContext["role"], sectors: string[], subscriptionReadOnly = false): AuthContext {
  return { userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors, subscriptionReadOnly, canSelfRegularizeSubscription: true, activeSector: null };
}

describe("quem grava e quem desfaz no Omie", () => {
  it("usuário comum do setor grava, mas não desfaz; o administrador do setor faz os dois", () => {
    expect(acessoAGravarNoOmie(ctx("SECTOR_USER", ["bpo"]), "bpo", true)).toEqual({ gravar: true, desfazer: false });
    expect(acessoAGravarNoOmie(ctx("SECTOR_ADMIN", ["bpo"]), "bpo", true)).toEqual({ gravar: true, desfazer: true });
    expect(acessoAGravarNoOmie(ctx("ADMIN", []), "bpo", true)).toEqual({ gravar: true, desfazer: true });
  });

  it("outro setor, Diretoria, assinatura vencida e módulo desligado não gravam", () => {
    const nada = { gravar: false, desfazer: false };
    expect(acessoAGravarNoOmie(ctx("SECTOR_ADMIN", ["fiscal"]), "bpo", true)).toEqual(nada);
    expect(acessoAGravarNoOmie(ctx("READONLY", []), "bpo", true)).toEqual(nada);
    expect(acessoAGravarNoOmie(ctx("SECTOR_ADMIN", ["bpo"], true), "bpo", true)).toEqual(nada);
    expect(acessoAGravarNoOmie(ctx("SUPER_ADMIN", []), "bpo", false)).toEqual(nada);
  });

  it("o setor é o que opera o módulo: transferido, vale o novo", () => {
    expect(acessoAGravarNoOmie(ctx("SECTOR_USER", ["financeiro"]), ["financeiro"], true).gravar).toBe(true);
    expect(acessoAGravarNoOmie(ctx("SECTOR_USER", ["bpo"]), ["financeiro"], true).gravar).toBe(false);
  });

  it("a NFS-e segue a mesma régua: emitir é gravar, cancelar é desfazer", () => {
    for (const quem of [ctx("SECTOR_USER", ["bpo"]), ctx("SECTOR_ADMIN", ["bpo"]), ctx("READONLY", []), ctx("SECTOR_USER", ["fiscal"]), ctx("ADMIN", [], true)]) {
      const g = acessoAGravarNoOmie(quem, "bpo", true);
      const e = acessoAEmissao(quem, "bpo", true);
      expect([e.emitir, e.cancelar]).toEqual([g.gravar, g.desfazer]);
    }
  });

  it("a recusa diz o porquê", () => {
    expect(recusaDaGravacao("gravar", false, "Contas a pagar")).toBe("O módulo Contas a pagar não está ligado.");
    expect(recusaDaGravacao("desfazer", true, "Contas a pagar")).toMatch(/administrador/);
  });
});

describe("as travas da virada e as ações que gravam no Omie", () => {
  const doOmie = { omieTitleId: "123", omieMovementId: null };
  const manual = { omieTitleId: null, omieMovementId: null };
  const semVirada = { omieCutoverAt: null };
  const virada = { omieCutoverAt: new Date("2026-11-01T12:00:00Z") };

  it("na fase 2 (módulo 4) baixa, desfazer a baixa e editar gravam no Omie; cancelar o título segue travado até a virada", () => {
    expect([...ACOES_QUE_GRAVAM_NO_OMIE].sort()).toEqual(["baixa", "desfazerBaixa", "editar"]);
    expect(caminhoDaAcao("baixa", doOmie, semVirada)).toEqual({ caminho: "omie" });
    expect(caminhoDaAcao("desfazerBaixa", doOmie, semVirada)).toEqual({ caminho: "omie" });
    expect(caminhoDaAcao("editar", doOmie, semVirada)).toEqual({ caminho: "omie" });
    expect(caminhoDaAcao("cancelar", doOmie, semVirada)).toEqual({ caminho: "travada", motivo: MOTIVO_DO_OMIE.cancelar });
  });

  it("o movimento de conta corrente que veio do Omie não é título: continua travado", () => {
    const movimento = { omieTitleId: null, omieMovementId: "456" };
    expect(caminhoDaAcao("baixa", movimento, semVirada)).toEqual({ caminho: "travada", motivo: MOTIVO_DO_OMIE.baixa });
  });

  it("a ação que passa a gravar vai pelo Omie; as outras continuam travadas", () => {
    const gravam = new Set(["baixa"] as const);
    expect(caminhoDaAcao("baixa", doOmie, semVirada, gravam)).toEqual({ caminho: "omie" });
    expect(caminhoDaAcao("desfazerBaixa", doOmie, semVirada, gravam)).toEqual({ caminho: "travada", motivo: MOTIVO_DO_OMIE.desfazerBaixa });
  });

  it("conta do Connect, ou empresa já virada: o caminho de sempre", () => {
    expect(caminhoDaAcao("baixa", manual, semVirada)).toEqual({ caminho: "connect" });
    expect(caminhoDaAcao("baixa", doOmie, virada, new Set(["baixa"] as const))).toEqual({ caminho: "connect" });
  });
});
