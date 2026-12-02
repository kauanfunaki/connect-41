import { describe, expect, it } from "vitest";
import { setorDeOrigem, temSetorDeOrigem } from "./setorDeOrigem";
import { setoresQuePodemAbrir } from "@/lib/chamados/acesso";
import type { AuthContext } from "./context";

const ctx = (sobre: Partial<AuthContext> = {}): AuthContext => ({
  userId: "u1", tenantId: "esc-a", homeTenantId: "esc-a", role: "SUPER_ADMIN", sectors: [],
  subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: "fiscal", ...sobre,
});

describe("setor de origem (Ajustes Gerais 6D)", () => {
  it("só o Administrador e o Super Admin têm", () => {
    expect(temSetorDeOrigem("SUPER_ADMIN")).toBe(true);
    expect(temSetorDeOrigem("ADMIN")).toBe(true);
    expect(temSetorDeOrigem("SECTOR_ADMIN")).toBe(false);
    expect(temSetorDeOrigem("READONLY")).toBe(false);
  });

  it("vale o de origem, e não o setor em que a pessoa está", () => {
    expect(setorDeOrigem(ctx({ originSector: "tech" }))).toBe("tech");
    expect(setorDeOrigem(ctx({ role: "ADMIN", originSector: "dp" }))).toBe("dp");
  });

  it("sem setor de origem (cadastro antigo, visita a outro escritório), nulo: segue o comportamento de antes", () => {
    expect(setorDeOrigem(ctx())).toBeNull();
    expect(setorDeOrigem(ctx({ originSector: null }))).toBeNull();
    expect(setorDeOrigem(ctx({ role: "SECTOR_USER", originSector: "dp" }))).toBeNull();
  });

  it("o chamado só se abre pelo setor de origem quando ele está entre os ativos", () => {
    const ativos = [{ code: "fiscal" }, { code: "tech" }, { code: "dp" }];
    const config = { enabled: true } as Parameters<typeof setoresQuePodemAbrir>[1];
    expect(setoresQuePodemAbrir(ctx(), config, ativos, "tech")).toEqual([{ code: "tech" }]);
    expect(setoresQuePodemAbrir(ctx(), config, ativos, null)).toEqual(ativos);
    // Desativado ou de outro escritório: o seletor de todos, como antes.
    expect(setoresQuePodemAbrir(ctx(), config, ativos, "bpo")).toEqual(ativos);
  });
});
