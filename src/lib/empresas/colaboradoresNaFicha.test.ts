import { beforeEach, describe, expect, it, vi } from "vitest";

// A porta do grupo "Colaboradores no DP" na ficha da empresa (Notion 07/12/2026,
// ponto 27, MEL-1204): com contexto simulado, sem banco — os setores do módulo
// e se ele está ligado vêm do mock, como no escritório.
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setoresDoModulo: vi.fn() }));
vi.mock("@/lib/auth/context", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/context")>();
  return { ...original, getAuthContext: vi.fn() };
});

import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import type { AuthContext } from "@/lib/auth/context";
import { MODULO_DA_EQUIPE } from "@/lib/pessoas/equipe";
import { veColaboradoresNaFicha } from "./colaboradoresNaFicha";

function ctx(parcial: Partial<AuthContext>): AuthContext {
  return {
    userId: "u",
    tenantId: "t",
    homeTenantId: "t",
    role: "SECTOR_USER",
    sectors: [],
    subscriptionReadOnly: false,
    canSelfRegularizeSubscription: false,
    activeSector: null,
    ...parcial,
  } as AuthContext;
}

const setores = vi.mocked(setoresDoModulo);
const ligado = vi.mocked(isModuleEnabled);

beforeEach(() => {
  setores.mockReset().mockResolvedValue(["dp"]);
  ligado.mockReset().mockResolvedValue(true);
});

describe("Colaboradores no DP na ficha da empresa — quem vê", () => {
  it("lê a porta do módulo da equipe, o mesmo da tela dos Colaboradores", async () => {
    await veColaboradoresNaFicha(ctx({ sectors: ["dp"] }));
    expect(setores).toHaveBeenCalledWith("t", MODULO_DA_EQUIPE);
  });

  it("quem é só do Fiscal não vê; quem é do DP vê", async () => {
    expect(await veColaboradoresNaFicha(ctx({ role: "SECTOR_USER", sectors: ["fiscal"] }))).toBe(false);
    expect(await veColaboradoresNaFicha(ctx({ role: "SECTOR_ADMIN", sectors: ["fiscal", "contabil"] }))).toBe(false);
    expect(await veColaboradoresNaFicha(ctx({ role: "SECTOR_USER", sectors: ["dp"] }))).toBe(true);
    expect(await veColaboradoresNaFicha(ctx({ role: "SECTOR_USER", sectors: ["fiscal", "dp"] }))).toBe(true);
  });

  it("quem tem permissão no setor por outro caminho também vê: o administrador e o setor do “Também em…”", async () => {
    expect(await veColaboradoresNaFicha(ctx({ role: "ADMIN" }))).toBe(true);
    setores.mockResolvedValue(["dp", "recrutamento"]);
    expect(await veColaboradoresNaFicha(ctx({ role: "SECTOR_USER", sectors: ["recrutamento"] }))).toBe(true);
  });

  it("com o módulo desligado, ninguém vê — o “Ver no DP” levaria a uma tela que não abre", async () => {
    ligado.mockResolvedValue(false);
    expect(await veColaboradoresNaFicha(ctx({ role: "ADMIN" }))).toBe(false);
    expect(await veColaboradoresNaFicha(ctx({ sectors: ["dp"] }))).toBe(false);
  });

  it("sem escritório no contexto, não vê", async () => {
    expect(await veColaboradoresNaFicha(ctx({ tenantId: "", sectors: ["dp"] }))).toBe(false);
  });
});
