import { beforeEach, describe, expect, it, vi } from "vitest";

// A etapa 2 do DP único (07/12/2026, MIG-1173): o ciclo num sentido só. A
// lista única (os Colaboradores do DP, com o Quadro de pessoal junto), as
// sub-páginas da ficha que levam às telas do DP e a Ceci do DP lendo o DP que
// calcula a folha. Perfis simulados de um setor só, como pede a regra de teste
// de gate por setor (a conta do Kauan é admin e vê tudo): só do DP, só do
// DP 2 (o token de antes da etapa 1) e de outro setor.

const h = vi.hoisted(() => ({ headers: new Map<string, string>() }));

vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headers.get(k) ?? null }) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setorDoModulo: vi.fn(), setoresDoModulo: vi.fn() }));

const { getAuthContext } = await import("./context");
const { alcancaModulo } = await import("./modulo");
const { MODULE_CATALOG, ORDEM_DAS_TELAS_DO_SETOR, MODULE_ROUTES } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");
const { MODULO_DA_EQUIPE } = await import("@/lib/pessoas/equipe");
const { MODULOS_DO_DP } = await import("@/lib/ia/ferramentas-dp");

/** O contexto como o proxy entrega: os setores do token. */
async function quem(setores: string[], papel = "SECTOR_USER") {
  h.headers = new Map([
    ["x-user-id", "u1"],
    ["x-tenant-id", ""],
    ["x-user-role", papel],
    ["x-user-sectors", setores.join(",")],
  ]);
  return getAuthContext();
}

/** Os setores da tela no escritório: o dono do catálogo e o "Também em…" pedido. */
const setoresDaTela = (code: string, tambemEm: string[] = []) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), tambemEm);
};

/** As telas para onde vão as sub-páginas da ficha, o painel da Home, os cartões, os blocos e a Ceci. */
const TELAS_DO_CICLO = ["dp2_colaboradores", "dp2_ferias", "dp2_rescisoes", "dp2_esocial", "dp2_painel"];

beforeEach(() => {
  h.headers = new Map();
});

describe("DP único, etapa 2: a lista única", () => {
  it("o Quadro de pessoal saiu do catálogo, do menu do DP e das rotas", () => {
    expect(MODULE_CATALOG.some((m) => m.code === "recrutamento_colaboradores_clientes")).toBe(false);
    expect(ORDEM_DAS_TELAS_DO_SETOR.dp).not.toContain("recrutamento_colaboradores_clientes");
    expect(Object.values(MODULE_ROUTES)).not.toContain("/colaboradores-clientes");
  });

  it("a equipe do escritório é do módulo dos Colaboradores do DP", () => {
    expect(MODULO_DA_EQUIPE).toBe("dp2_colaboradores");
  });

  it("as telas do DP 2 nascem ligadas (são o DP)", () => {
    for (const m of MODULE_CATALOG.filter((x) => x.code.startsWith("dp2_"))) expect(m.defaultEnabled, m.code).toBe(true);
  });

  it("só do DP: abre a lista única e as telas do ciclo", async () => {
    const ctx = await quem(["dp"]);
    for (const code of TELAS_DO_CICLO) {
      expect(alcancaModulo(ctx, setoresDaTela(code), true, "ver"), code).toBe(true);
      expect(alcancaModulo(ctx, setoresDaTela(code), true, "agir"), code).toBe(true);
    }
  });

  it("só do DP 2 (token de antes da etapa 1): abre as mesmas telas", async () => {
    const ctx = await quem(["dp2"]);
    for (const code of TELAS_DO_CICLO) expect(alcancaModulo(ctx, setoresDaTela(code), true, "ver"), code).toBe(true);
  });

  it("de outro setor: não abre a lista nem a equipe", async () => {
    const ctx = await quem(["bpo"]);
    for (const code of TELAS_DO_CICLO) expect(alcancaModulo(ctx, setoresDaTela(code), true, "ver"), code).toBe(false);
    expect(alcancaModulo(ctx, setoresDaTela(MODULO_DA_EQUIPE), true, "ver")).toBe(false);
  });

  it("o Recrutamento continua com a lista pelo \"Também em…\" (a migration copia o do Quadro)", async () => {
    const ctx = await quem(["recrutamento"]);
    expect(alcancaModulo(ctx, setoresDaTela("dp2_colaboradores"), true, "ver")).toBe(false);
    expect(alcancaModulo(ctx, setoresDaTela("dp2_colaboradores", ["recrutamento"]), true, "ver")).toBe(true);
  });
});

describe("DP único, etapa 2: a Ceci do DP lê o DP que calcula a folha", () => {
  it("as portas das ferramentas são as telas do DP, e quem é só do DP passa por todas", async () => {
    const ctx = await quem(["dp"]);
    for (const code of Object.keys(MODULOS_DO_DP)) expect(alcancaModulo(ctx, setoresDaTela(code), true, "agir"), code).toBe(true);
  });

  it("quem é de outro setor não passa por nenhuma", async () => {
    const ctx = await quem(["fiscal"]);
    for (const code of Object.keys(MODULOS_DO_DP)) expect(alcancaModulo(ctx, setoresDaTela(code), true, "ver"), code).toBe(false);
  });
});
