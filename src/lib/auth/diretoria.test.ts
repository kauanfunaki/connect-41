import { describe, expect, it } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";
import type { AuthContext } from "./context";
import { canActOnSector, canViewSector, eDiretoria, podeExportar } from "./papeis";
import { alcancaModulo } from "./modulo";
import { ROLE_LABELS } from "@/lib/roles";

// O papel Diretoria (02/12/2026, FUN-962): o READONLY ganhou o nome e a regra
// "lê todas as telas, sem criar, editar nem excluir"; e quem vê exporta.

const quem = (role: UserRole, sectors: string[] = [], subscriptionReadOnly = false) =>
  ({ userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors, subscriptionReadOnly, activeSector: null, canSelfRegularizeSubscription: false }) as AuthContext;

describe("o papel Diretoria", () => {
  it("é o READONLY, com o rótulo novo", () => {
    expect(ROLE_LABELS.READONLY).toBe("Diretoria");
    expect(eDiretoria(quem("READONLY"))).toBe(true);
    for (const r of ["SUPER_ADMIN", "ADMIN", "SECTOR_ADMIN", "SECTOR_USER"] as const) expect(eDiretoria(quem(r, ["fiscal"]))).toBe(false);
  });

  it("vê todo setor e não age em nenhum", () => {
    const diretoria = quem("READONLY");
    for (const setor of ["fiscal", "societario", "bpo", ["dp", "rh"]]) {
      expect(canViewSector(diretoria, setor)).toBe(true);
      expect(canActOnSector(diretoria, setor)).toBe(false);
    }
  });
});

describe("podeExportar: quem vê exporta", () => {
  it("a Diretoria exporta de qualquer setor", () => {
    expect(podeExportar(quem("READONLY"), "bpo")).toBe(true);
    expect(podeExportar(quem("READONLY"), ["contabil", "fiscal"])).toBe(true);
  });

  it("a pessoa do setor exporta o dela, e não o dos outros", () => {
    expect(podeExportar(quem("SECTOR_USER", ["bpo"]), "bpo")).toBe(true);
    expect(podeExportar(quem("SECTOR_USER", ["dp"]), "bpo")).toBe(false);
  });

  it("a assinatura em somente leitura exporta (ela barra escrita, e exportar é leitura)", () => {
    expect(podeExportar(quem("SECTOR_USER", ["bpo"], true), "bpo")).toBe(true);
    expect(podeExportar(quem("ADMIN", [], true), "bpo")).toBe(true);
    expect(canActOnSector(quem("SECTOR_USER", ["bpo"], true), "bpo")).toBe(false);
  });

  it("no gate de módulo, o nível \"exportar\" segue a régua de ver, e o módulo desligado barra todos", () => {
    const diretoria = quem("READONLY");
    expect(alcancaModulo(diretoria, ["contabil"], true, "exportar")).toBe(true);
    expect(alcancaModulo(diretoria, ["contabil"], true, "agir")).toBe(false);
    expect(alcancaModulo(diretoria, ["contabil"], false, "exportar")).toBe(false);
    expect(alcancaModulo(quem("SECTOR_USER", ["dp"]), ["contabil"], true, "exportar")).toBe(false);
  });
});
