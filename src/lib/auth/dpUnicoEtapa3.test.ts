import { beforeEach, describe, expect, it, vi } from "vitest";

// A etapa 3 do DP único (07/12/2026, MIG-1173): as telas sem par no DP 2
// (Horas extras, Escalas, Treinamentos, Avaliações) ficam no DP, e a aprovação
// da hora extra é de quem gere a tela. Perfis simulados de um setor só (a
// conta do Kauan é admin e vê tudo): só do DP, só do DP 2 e de outro setor.

const h = vi.hoisted(() => ({ headers: new Map<string, string>() }));

vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headers.get(k) ?? null }) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setorDoModulo: vi.fn(), setoresDoModulo: vi.fn() }));

const { getAuthContext } = await import("./context");
const { alcancaModulo } = await import("./modulo");
const { MODULE_CATALOG } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");

async function quem(setores: string[], papel = "SECTOR_ADMIN") {
  h.headers = new Map([
    ["x-user-id", "u1"],
    ["x-tenant-id", ""],
    ["x-user-role", papel],
    ["x-user-sectors", setores.join(",")],
  ]);
  return getAuthContext();
}
const setoresDaTela = (code: string) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), []);
};
const SEM_PAR = ["dp_horas_extras", "dp_escalas", "dp_treinamentos", "dp_avaliacoes"];

beforeEach(() => {
  h.headers = new Map();
});

describe("DP único, etapa 3: o que não tem par no DP 2", () => {
  it("as telas sem par ficam no DP, nos grupos Jornada e Desenvolvimento", () => {
    for (const code of SEM_PAR) expect(MODULE_CATALOG.find((m) => m.code === code)?.sectorCode, code).toBe("dp");
    expect(MODULE_CATALOG.find((m) => m.code === "dp_horas_extras")?.group).toBe("Jornada");
    expect(MODULE_CATALOG.find((m) => m.code === "dp_treinamentos")?.group).toBe("Desenvolvimento");
  });

  it("só do DP: abre e aprova (gerir) as horas extras", async () => {
    const ctx = await quem(["dp"]);
    for (const code of SEM_PAR) expect(alcancaModulo(ctx, setoresDaTela(code), true, "gerir"), code).toBe(true);
  });

  it("só do DP 2 (token de antes da etapa 1): o mesmo", async () => {
    const ctx = await quem(["dp2"]);
    for (const code of SEM_PAR) expect(alcancaModulo(ctx, setoresDaTela(code), true, "gerir"), code).toBe(true);
  });

  it("quem é só membro do DP vê, mas não aprova", async () => {
    const ctx = await quem(["dp"], "SECTOR_USER");
    expect(alcancaModulo(ctx, setoresDaTela("dp_horas_extras"), true, "ver")).toBe(true);
    expect(alcancaModulo(ctx, setoresDaTela("dp_horas_extras"), true, "gerir")).toBe(false);
  });

  it("de outro setor: nada", async () => {
    const ctx = await quem(["fiscal"]);
    for (const code of SEM_PAR) expect(alcancaModulo(ctx, setoresDaTela(code), true, "ver"), code).toBe(false);
  });
});
