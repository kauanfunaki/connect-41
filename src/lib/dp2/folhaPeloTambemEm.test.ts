import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Quem mexe na folha pelas telas do DP (08/12/2026, BUG-1273, decisão do
// Kauan no item 15): o setor dono da tela (o DP) e o acesso total. Quem entra
// só pelo "Também em…" — o Recrutamento, que a etapa 2 ligou a DP ›
// Colaboradores — vê, com o botão desabilitado e o motivo, e a ação recusa
// com o mesmo texto. Perfis simulados de um setor só (a conta do Kauan é
// admin e vê tudo).

const estado = vi.hoisted(() => ({
  ctx: null as unknown,
  /** Os setores da tela no escritório, o dono primeiro. */
  setores: {} as Record<string, string[]>,
}));

vi.mock("@/lib/auth/context", async (original) => ({
  ...(await original<typeof import("@/lib/auth/context")>()),
  getAuthContext: vi.fn(async () => estado.ctx),
}));
vi.mock("@/lib/modules", () => ({
  setoresDoModulo: vi.fn(async (_t: string, m: string) => estado.setores[m] ?? null),
  isModuleEnabled: vi.fn(async () => true),
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/dp2/recusaDoDp2", () => ({ recusaDoDp2: vi.fn(async () => null) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } = await import("./folhaPeloTambemEm");
const { acesso, semAcesso, recusaDaFolha } = await import("./acoesComuns");
import type { AuthContext } from "@/lib/auth/context";

function quem(setores: string[], role: AuthContext["role"] = "SECTOR_USER"): AuthContext {
  return { userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors: setores, subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null } as AuthContext;
}

const COLABORADORES = ["dp", "recrutamento"];
const SO_DO_RECRUTAMENTO = quem(["recrutamento"]);
const DO_DP = quem(["dp"]);
const ADMIN = quem([], "ADMIN");

beforeEach(() => {
  estado.ctx = SO_DO_RECRUTAMENTO;
  estado.setores = { dp2_colaboradores: COLABORADORES, dp2_competencia: ["dp", "recrutamento"], dp2_decimo: ["dp"], dp_horas_extras: ["dp", "recrutamento"] };
});

describe("a regra", () => {
  it("o dono da tela e o acesso total mexem na folha; só pelo \"Também em…\", não", () => {
    expect(mexeNaFolha(DO_DP, COLABORADORES)).toBe(true);
    expect(mexeNaFolha(ADMIN, COLABORADORES)).toBe(true);
    expect(mexeNaFolha(quem([], "SUPER_ADMIN"), COLABORADORES)).toBe(true);
    expect(mexeNaFolha(quem(["recrutamento", "dp"]), COLABORADORES)).toBe(true);
    expect(mexeNaFolha(SO_DO_RECRUTAMENTO, COLABORADORES)).toBe(false);
    // Tela transferida para o Recrutamento: ele é o dono, e o DP entra pelo "Também em…".
    expect(mexeNaFolha(SO_DO_RECRUTAMENTO, ["recrutamento", "dp"])).toBe(true);
    expect(mexeNaFolha(DO_DP, ["recrutamento", "dp"])).toBe(false);
  });
});

describe("acesso e semAcesso das ações do DP", () => {
  it("Recrutamento só pelo \"Também em…\": vê, mas agir e gerir são recusados com o texto da folha", async () => {
    expect(await acesso("dp2_colaboradores", "ver")).not.toBeNull();
    expect(await acesso("dp2_colaboradores", "agir")).toBeNull();
    expect(await semAcesso("dp2_colaboradores", "agir")).toEqual({ ok: false, texto: TEXTO_DA_FOLHA_SO_DO_DONO });
    expect(await recusaDaFolha(SO_DO_RECRUTAMENTO, "dp_horas_extras")).toBe(TEXTO_DA_FOLHA_SO_DO_DONO);
  });

  it("o DP e o administrador agem", async () => {
    estado.ctx = DO_DP;
    expect(await acesso("dp2_colaboradores", "agir")).toMatchObject({ tenantId: "t1" });
    estado.ctx = ADMIN;
    expect(await acesso("dp2_colaboradores", "gerir")).toMatchObject({ tenantId: "t1" });
    expect(await recusaDaFolha(ADMIN, "dp2_colaboradores")).toBeNull();
  });

  it("quem não alcança a tela recebe o \"Sem permissão\" de sempre", async () => {
    estado.ctx = quem(["fiscal"]);
    expect(await acesso("dp2_colaboradores", "agir")).toBeNull();
    expect(await semAcesso("dp2_colaboradores", "agir")).toEqual({ ok: false, texto: "Sem permissão para isto no DP." });
  });
});

describe("onde a regra vale", () => {
  const RAIZ = process.cwd();
  const ler = (...p: string[]) => readFileSync(path.join(RAIZ, ...p), "utf8");

  it("toda ação do DP que recusava com o \"Sem permissão\" genérico diz o motivo do \"Também em…\"", () => {
    const pasta = path.join(RAIZ, "src", "app", "(app)", "dp2");
    const arquivos = [path.join(pasta, "actions.ts"), ...readdirSync(path.join(pasta, "acoes")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => path.join(pasta, "acoes", f))];
    for (const f of arquivos) expect(readFileSync(f, "utf8"), f).not.toMatch(/if \(!a\) return SEM_PERMISSAO;/);
    expect(ler("src", "app", "(app)", "dp2", "actions.ts").match(/if \(!a\) return semAcesso\(/g)?.length).toBeGreaterThan(100);
  });

  it("as telas: podeAgir sem o \"Também em…\", e o lançamento, a ocorrência e o inativar desabilitados com o motivo", () => {
    const tela = ler("src", "lib", "dp2", "tela.ts");
    expect(tela).toMatch(/podeAgir: canActOnSector\(ctx, setor\) && mexeNaFolha\(ctx, setor\)/);
    expect(tela).toMatch(/semFolha: canActOnSector\(ctx, setor\) && !mexeNaFolha\(ctx, setor\) \? TEXTO_DA_FOLHA_SO_DO_DONO : null/);
    const colaboradores = ler("src", "app", "(app)", "dp2", "colaboradores", "page.tsx");
    expect(colaboradores).toMatch(/acao=\{registrarOcorrenciaAction\}[^>]*bloqueado=\{tela\.semFolha \?\? undefined\}/);
    expect(colaboradores).toMatch(/semFolha=\{tela\.semFolha\}/);
    expect(ler("src", "components", "dp2", "AtestadosEFaltas.tsx")).toMatch(/acao=\{registrarAusenciaAction\}[^>]*bloqueado=/);
    expect(ler("src", "components", "colaboradores", "ColaboradoresTable.tsx")).toMatch(/disabled title=\{semFolha\}/);
    expect(ler("src", "app", "(app)", "horas-extras", "page.tsx")).toMatch(/disabled=\{!!semFolha\} title=\{semFolha \?\? undefined\}/);
  });

  it("as ações fora do DP que mexem na folha: inativar em massa e aprovar hora extra", () => {
    expect(ler("src", "app", "(app)", "pessoas", "actions.ts")).toMatch(/const semFolha = await recusaDaFolha\(ctx, MODULO_DA_EQUIPE\);/);
    expect(ler("src", "app", "(app)", "horas-extras", "actions.ts")).toMatch(/if \(await recusaDaFolha\(ctx, "dp_horas_extras"\)\) return null;/);
    // A admissão digital (gerar e concluir o link) é do Recrutamento: fica de fora.
    expect(ler("src", "app", "(app)", "pessoas", "[id]", "admissao-actions.ts")).not.toMatch(/recusaDaFolha/);
  });
});
