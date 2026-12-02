import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { getModuleDef } from "@/lib/module-catalog";
import { acessoAEmissao, MODULO_EMITIR_NFSE } from "./acessoEmissao";

// Perfil simulado, no padrão de src/lib/recrutamento/acessoVagas.test.ts: a
// conta do Kauan é administradora e vê tudo, então a regra do setor só se
// prova assim.
function ctx(role: AuthContext["role"], sectors: string[], subscriptionReadOnly = false): AuthContext {
  return {
    userId: "u1",
    tenantId: "t1",
    homeTenantId: "t1",
    role,
    sectors,
    subscriptionReadOnly,
    canSelfRegularizeSubscription: true,
    activeSector: null,
  };
}

const BPO = getModuleDef(MODULO_EMITIR_NFSE)!.sectorCode;

describe("quem emite e quem cancela NFS-e pelo Connect", () => {
  const NADA = { ver: false, emitir: false, cancelar: false };
  const TUDO = { ver: true, emitir: true, cancelar: true };

  it("o módulo nasce no BPO e desligado", () => {
    expect(getModuleDef(MODULO_EMITIR_NFSE)).toMatchObject({ sectorCode: "bpo", defaultEnabled: false });
  });

  it("administrador do setor vê, emite e cancela", () => {
    expect(acessoAEmissao(ctx("SECTOR_ADMIN", [BPO]), BPO, true)).toEqual(TUDO);
  });

  it("usuário comum do setor vê e emite, mas não cancela (melhoria-984)", () => {
    expect(acessoAEmissao(ctx("SECTOR_USER", [BPO]), BPO, true)).toEqual({ ver: true, emitir: true, cancelar: false });
  });

  it("quem é de outro setor nem vê — coordenador de lá inclusive", () => {
    expect(acessoAEmissao(ctx("SECTOR_USER", ["dp"]), BPO, true)).toEqual(NADA);
    expect(acessoAEmissao(ctx("SECTOR_ADMIN", ["dp"]), BPO, true)).toEqual(NADA);
  });

  it("leitura geral (READONLY) vê, mas nunca emite nem cancela", () => {
    expect(acessoAEmissao(ctx("READONLY", []), BPO, true)).toEqual({ ver: true, emitir: false, cancelar: false });
  });

  it("módulo desligado fecha para todos, administrador do escritório inclusive", () => {
    for (const quem of [ctx("SECTOR_ADMIN", [BPO]), ctx("SECTOR_USER", [BPO]), ctx("ADMIN", []), ctx("SUPER_ADMIN", []), ctx("READONLY", [])]) {
      expect(acessoAEmissao(quem, BPO, false)).toEqual(NADA);
    }
  });

  it("administrador do escritório emite e cancela, como em qualquer setor", () => {
    expect(acessoAEmissao(ctx("ADMIN", []), BPO, true)).toEqual(TUDO);
    expect(acessoAEmissao(ctx("SUPER_ADMIN", []), BPO, true)).toEqual(TUDO);
  });

  it("assinatura vencida: vê, mas ninguém do setor emite nem cancela", () => {
    expect(acessoAEmissao(ctx("SECTOR_ADMIN", [BPO], true), BPO, true)).toEqual({ ver: true, emitir: false, cancelar: false });
    expect(acessoAEmissao(ctx("SECTOR_USER", [BPO], true), BPO, true)).toEqual({ ver: true, emitir: false, cancelar: false });
  });

  it("vale o setor que opera o módulo no escritório, não o do catálogo", () => {
    // Escritório que passou o módulo para o Fiscal: quem é só do BPO sai.
    expect(acessoAEmissao(ctx("SECTOR_ADMIN", [BPO]), "fiscal", true)).toEqual(NADA);
    expect(acessoAEmissao(ctx("SECTOR_USER", [BPO]), "fiscal", true)).toEqual(NADA);
    expect(acessoAEmissao(ctx("SECTOR_ADMIN", ["fiscal"]), "fiscal", true)).toEqual(TUDO);
    expect(acessoAEmissao(ctx("SECTOR_USER", ["fiscal"]), "fiscal", true)).toEqual({ ver: true, emitir: true, cancelar: false });
  });
});
