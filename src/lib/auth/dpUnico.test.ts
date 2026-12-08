import { beforeEach, describe, expect, it, vi } from "vitest";

// A continuidade do acesso na etapa 1 do DP único (07/12/2026, MIG-1173): as
// telas do DP 2 mudaram para o setor DP no catálogo, e quem é só do DP 2 — o
// token de antes da migration, ou quem for posto só no DP 2 depois dela —
// continua abrindo todas elas. Perfis simulados de um setor só, como pede a
// regra de teste de gate por setor (a conta do Kauan é admin e vê tudo).

const h = vi.hoisted(() => ({ headers: new Map<string, string>() }));

vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headers.get(k) ?? null }) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setorDoModulo: vi.fn(), setoresDoModulo: vi.fn() }));

const { getAuthContext, scopedSectors } = await import("./context");
const { alcancaModulo } = await import("./modulo");
const { HEADER_SETOR_ATIVO } = await import("./activeSector");
const { MODULE_CATALOG } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");

const TELAS_DO_DP2 = MODULE_CATALOG.filter((m) => m.code.startsWith("dp2_"));
const TELAS_DO_DP_ATUAL = MODULE_CATALOG.filter((m) => m.code.startsWith("dp_"));

/** O contexto como o proxy entrega: os setores do token e o setor do cookie ou do endereço. */
async function quem(setores: string[], dica: string | null = null, papel = "SECTOR_USER") {
  h.headers = new Map([
    ["x-user-id", "u1"],
    ["x-tenant-id", ""],
    ["x-user-role", papel],
    ["x-user-sectors", setores.join(",")],
  ]);
  if (dica) h.headers.set(HEADER_SETOR_ATIVO, dica);
  return getAuthContext();
}

/** Os setores da tela no escritório, sem transferência nem "Também em" (ou com a transferência para o `dp2` que a migration zerou). */
const setoresDaTela = (code: string) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), []);
};

beforeEach(() => {
  h.headers = new Map();
});

describe("DP único, etapa 1: as telas do DP 2 no DP", () => {
  it("todas as telas do DP 2 são do DP no catálogo, com o mesmo código e sem o \"2\" no nome", () => {
    expect(TELAS_DO_DP2.length).toBeGreaterThan(10);
    for (const m of TELAS_DO_DP2) {
      expect(m.sectorCode, m.code).toBe("dp");
      expect(m.label, m.code).not.toMatch(/DP 2/);
    }
  });

  it("quem é só do DP 2 continua abrindo e agindo em todas as telas do DP 2", async () => {
    const ctx = await quem(["dp2"]);
    expect(ctx.sectors).toEqual(["dp2", "dp"]);
    for (const m of TELAS_DO_DP2) {
      expect(alcancaModulo(ctx, setoresDaTela(m.code), true, "ver"), m.code).toBe(true);
      expect(alcancaModulo(ctx, setoresDaTela(m.code), true, "agir"), m.code).toBe(true);
    }
  });

  it("quem é só do DP 2 cai no DP como setor ativo, pelo cookie ou endereço antigo ou sem nada", async () => {
    expect((await quem(["dp2"])).activeSector).toBe("dp");
    expect((await quem(["dp2"], "dp2")).activeSector).toBe("dp");
    // Com outro setor, a escolha continua da pessoa; o `dp2` antigo leva ao DP.
    expect((await quem(["dp2", "bpo"], "dp2")).activeSector).toBe("dp");
    expect((await quem(["dp2", "bpo"], "bpo")).activeSector).toBe("bpo");
    expect((await quem(["dp2", "bpo"])).activeSector).toBeNull();
  });

  it("no DP, o escopo de leitura de quem é do DP 2 leva o que ainda está no DP 2", async () => {
    expect(scopedSectors(await quem(["dp2"]))).toEqual(["dp", "dp2"]);
    expect(scopedSectors(await quem(["dp"]))).toEqual(["dp"]);
    expect(scopedSectors(await quem([], "dp", "ADMIN"))).toEqual(["dp", "dp2"]);
  });

  it("quem é só do DP não ganha o DP 2, e abre as telas do DP (as do DP 2 incluídas, decisão 5)", async () => {
    const ctx = await quem(["dp"]);
    expect(ctx.sectors).toEqual(["dp"]);
    expect(ctx.activeSector).toBe("dp");
    for (const m of [...TELAS_DO_DP2, ...TELAS_DO_DP_ATUAL]) expect(alcancaModulo(ctx, setoresDaTela(m.code), true, "ver"), m.code).toBe(true);
  });

  it("quem é de outro setor continua sem as telas do DP", async () => {
    const ctx = await quem(["bpo"]);
    for (const m of TELAS_DO_DP2) expect(alcancaModulo(ctx, setoresDaTela(m.code), true, "ver"), m.code).toBe(false);
  });

  it("tela desligada continua fechada para quem era do DP 2", async () => {
    const ctx = await quem(["dp2"]);
    expect(alcancaModulo(ctx, setoresDaTela("dp2_competencia"), false, "ver")).toBe(false);
  });
});
