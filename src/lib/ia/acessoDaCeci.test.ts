import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A porta da tela Ceci (08/12/2026, provisório até a decisão do Kauan): com a
// IA toda na Ceci (módulo `tech_ceci`, desligado por padrão, setor Tech), o
// Administrador e o Super Admin abrem a tela mesmo sem o módulo — um escritório
// sem o setor Tech precisa de onde configurar os agentes. Os outros papéis
// continuam pelo módulo. Perfis simulados, como pede a regra de teste de gate
// por setor (a conta do Kauan é admin e vê tudo).

const h = vi.hoisted(() => ({
  headers: new Map<string, string>(),
  ligado: false,
  setores: null as string[] | null,
}));

vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headers.get(k) ?? null }) }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ tenant: { findUnique: async () => null }, subscription: { findUnique: async () => null } }),
}));
vi.mock("@/lib/modules", () => ({
  isModuleEnabled: vi.fn(async () => h.ligado),
  setorDoModulo: vi.fn(async () => h.setores?.[0] ?? null),
  setoresDoModulo: vi.fn(async () => h.setores),
}));

const { abrirTelaDaCeci, podeAbrirACeci } = await import("./acessoDaCeci");
const { getAuthContext } = await import("@/lib/auth/context");

/** O contexto como o proxy entrega: o escritório, o papel e os setores do token. */
async function quem(setores: string[], papel: string) {
  h.headers = new Map([
    ["x-user-id", "u1"],
    ["x-tenant-id", "escritorio-sem-tech"],
    ["x-user-role", papel],
    ["x-user-sectors", setores.join(",")],
  ]);
  return getAuthContext();
}

beforeEach(() => {
  // O escritório sem o setor Tech: o módulo da Ceci desligado e sem setor.
  h.ligado = false;
  h.setores = null;
});

describe("a tela Ceci num escritório sem o setor Tech", () => {
  it.each(["ADMIN", "SUPER_ADMIN"])("o %s abre a tela e vê o atalho de Integrações", async (papel) => {
    const ctx = await quem([], papel);
    expect(await podeAbrirACeci(ctx)).toBe(true);
    await expect(abrirTelaDaCeci()).resolves.toMatchObject({ ctx: { role: papel, tenantId: "escritorio-sem-tech" } });
  });

  it.each([
    ["SECTOR_ADMIN", ["fiscal"]],
    ["SECTOR_USER", ["dp"]],
    ["READONLY", []],
  ] as const)("o %s sem o módulo continua sem acesso", async (papel, setores) => {
    const ctx = await quem([...setores], papel);
    expect(await podeAbrirACeci(ctx)).toBe(false);
    await expect(abrirTelaDaCeci()).rejects.toThrow("NOT_FOUND");
  });
});

describe("a tela Ceci com o módulo ligado na Tech", () => {
  beforeEach(() => {
    h.ligado = true;
    h.setores = ["tech"];
  });

  it("quem é da Tech abre pelo módulo", async () => {
    const ctx = await quem(["tech"], "SECTOR_USER");
    expect(await podeAbrirACeci(ctx)).toBe(true);
    await expect(abrirTelaDaCeci()).resolves.toBeTruthy();
  });

  it("quem é de outro setor, não", async () => {
    const ctx = await quem(["fiscal"], "SECTOR_USER");
    expect(await podeAbrirACeci(ctx)).toBe(false);
    await expect(abrirTelaDaCeci()).rejects.toThrow("NOT_FOUND");
  });
});

describe("onde a porta vale", () => {
  const ler = (...p: string[]) => readFileSync(path.join(process.cwd(), ...p), "utf8");

  it("a página usa a porta da Ceci, e o atalho de Integrações também", () => {
    expect(ler("src", "app", "(app)", "ceci", "page.tsx")).toMatch(/const \{ ctx \} = await abrirTelaDaCeci\(\)/);
    expect(ler("src", "app", "(app)", "admin", "integracoes", "page.tsx")).toMatch(/const abreACeci = podeConfigurar && \(await podeAbrirACeci\(ctx\)\)/);
  });

  it("o admin ajusta sem o módulo: as ações da Ceci conferem o papel, não o módulo", () => {
    const acoes = ler("src", "app", "(app)", "ceci", "actions.ts");
    expect(acoes).toMatch(/if \(!isFullWrite\(ctx\.role\)\) return/);
    expect(acoes).not.toMatch(/podeNoModulo|abrirTelaDoModulo|tech_ceci/);
  });
});
