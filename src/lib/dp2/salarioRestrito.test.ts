import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// O salário restrito no DP (08/12/2026, provisório até a decisão do Kauan):
// quem entra em DP › Colaboradores só pelo "Também em…" (o Recrutamento, que a
// etapa 2 copiou do Quadro de pessoal) e quem não tem a permissão de salário na
// empresa do escritório veem "Restrito", não abrem o contrato, a competência
// nem o holerite. Perfis simulados de um setor só, como pede a regra de teste
// de gate por setor (a conta do Kauan é admin e vê tudo).

const estado = vi.hoisted(() => ({
  permissaoDeSalario: false,
  doEscritorio: ["escritorio"] as string[],
  setores: {} as Record<string, string[] | null>,
}));

vi.mock("@/lib/auth/sensitiveFields", () => ({ canViewSensitiveField: vi.fn(async () => estado.permissaoDeSalario) }));
vi.mock("@/lib/empresas/doEscritorioServidor", () => ({ empresasDoEscritorio: vi.fn(async () => estado.doEscritorio) }));
vi.mock("@/lib/modules", () => ({ setoresDoModulo: vi.fn(async (_t: string, m: string) => estado.setores[m] ?? null) }));

const { entraSoPeloTambemEm, motivoDoSalarioRestrito } = await import("./salarioRestrito");
const { salarioRestrito, salarioRestritoNoModulo } = await import("./salarioRestritoServidor");
const { MODULE_CATALOG } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");
import type { AuthContext } from "@/lib/auth/context";

/** Os setores da tela no escritório: o dono do catálogo e o "Também em…" pedido. */
const setoresDaTela = (code: string, tambemEm: string[] = []) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), tambemEm);
};

function quem(setores: string[], role: AuthContext["role"] = "SECTOR_USER"): AuthContext {
  return { userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors: setores, subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null } as AuthContext;
}

const COLABORADORES = setoresDaTela("dp2_colaboradores", ["recrutamento"]);
const SO_DO_RECRUTAMENTO = quem(["recrutamento"]);
const DO_DP = quem([COLABORADORES[0]]);
const ADMIN = quem([], "ADMIN");

beforeEach(() => {
  estado.permissaoDeSalario = false;
  estado.doEscritorio = ["escritorio"];
  estado.setores = { dp2_colaboradores: COLABORADORES, dp2_competencia: setoresDaTela("dp2_competencia", ["recrutamento"]), dp2_decimo: setoresDaTela("dp2_decimo") };
});

describe("salário restrito: a regra", () => {
  it("o dono da tela é o DP, e o Recrutamento está no \"Também em…\"", () => {
    expect(COLABORADORES[0]).not.toBe("recrutamento");
    expect(COLABORADORES).toContain("recrutamento");
  });

  it("só pelo \"Também em…\": quem não é do setor dono nem vê todos os setores", () => {
    expect(entraSoPeloTambemEm(SO_DO_RECRUTAMENTO, COLABORADORES)).toBe(true);
    expect(entraSoPeloTambemEm(DO_DP, COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem(["recrutamento", COLABORADORES[0]]), COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(ADMIN, COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem([], "SUPER_ADMIN"), COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem([], "READONLY"), COLABORADORES)).toBe(false);
  });

  it("a permissão de salário libera sempre; sem ela, o \"Também em…\" vem antes da equipe", () => {
    expect(motivoDoSalarioRestrito({ temPermissaoDeSalario: true, soPeloTambemEm: true, daEquipe: true })).toBeNull();
    expect(motivoDoSalarioRestrito({ temPermissaoDeSalario: false, soPeloTambemEm: true, daEquipe: true })).toBe("tambem-em");
    expect(motivoDoSalarioRestrito({ temPermissaoDeSalario: false, soPeloTambemEm: false, daEquipe: true })).toBe("equipe");
    expect(motivoDoSalarioRestrito({ temPermissaoDeSalario: false, soPeloTambemEm: false, daEquipe: false })).toBeNull();
  });
});

describe("salário restrito: os perfis em DP › Colaboradores", () => {
  it("usuário só do Recrutamento, com a tela pelo \"Também em…\": restrito em toda empresa", async () => {
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, COLABORADORES, "cliente")).toBe("tambem-em");
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, COLABORADORES, "escritorio")).toBe("tambem-em");
  });

  it("o Recrutamento com a permissão de salário vê", async () => {
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, COLABORADORES, "cliente")).toBeNull();
  });

  it("usuário do DP sem a permissão de salário: vê nas clientes, restrito na empresa do escritório", async () => {
    expect(await salarioRestrito(DO_DP, COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(DO_DP, COLABORADORES, "escritorio")).toBe("equipe");
  });

  it("usuário do DP com a permissão de salário vê tudo", async () => {
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(DO_DP, COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(DO_DP, COLABORADORES, "escritorio")).toBeNull();
  });

  it("admin: vê nas clientes; na empresa do escritório, só com a permissão (o grant é explícito)", async () => {
    expect(await salarioRestrito(ADMIN, COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(ADMIN, COLABORADORES, "escritorio")).toBe("equipe");
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(ADMIN, COLABORADORES, "escritorio")).toBeNull();
  });
});

describe("salário restrito: a competência e o holerite (a competência serve ao 13º)", () => {
  const COMPETENCIA = ["dp2_competencia", "dp2_decimo"];

  it("o DP sem a permissão não baixa holerite da empresa do escritório; das clientes, baixa", async () => {
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "escritorio")).toBe("equipe");
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "cliente")).toBeNull();
  });

  it("o DP com a permissão e o admin com a permissão baixam", async () => {
    estado.permissaoDeSalario = true;
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "escritorio")).toBeNull();
    expect(await salarioRestritoNoModulo(ADMIN, COMPETENCIA, "escritorio")).toBeNull();
  });

  it("quem chega à competência só pelo \"Também em…\" fica restrito", async () => {
    expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, COMPETENCIA, "cliente")).toBe("tambem-em");
  });
});

describe("salário restrito: onde a regra vale", () => {
  const RAIZ = process.cwd();
  const ler = (...p: string[]) => readFileSync(path.join(RAIZ, ...p), "utf8");

  it("a tela de Colaboradores, o contrato e as seções com valores", () => {
    const tela = ler("src", "app", "(app)", "dp2", "colaboradores", "page.tsx");
    expect(tela).toMatch(/const restrito = await salarioRestrito\(tela\.ctx, tela\.setores, tela\.empresa\.id\)/);
    expect(tela).toMatch(/acao=\{tela\.podeAgir && !escondeSalario \? salvarVinculoAction : undefined\}/);
    for (const secao of ["Transparência salarial", "Reajuste coletivo e histórico salarial", "Ficha financeira anual", "Informe de rendimentos", "Simular o custo"]) {
      const i = tela.search(new RegExp(`titulo="${secao}`));
      expect(i, secao).toBeGreaterThan(0);
      expect(tela.slice(Math.max(0, i - 200), i), secao).toMatch(/!escondeSalario/);
    }
  });

  it("as ações que gravam ou mostram o salário", () => {
    const acoes = ler("src", "app", "(app)", "dp2", "actions.ts");
    for (const nome of ["salvarVinculoAction", "reajusteColetivoAction", "aplicarNiveisAction", "reajusteDaHoraAulaAction", "guardarDocumentoAction"]) {
      const corpo = acoes.slice(acoes.indexOf(`export async function ${nome}(`)).slice(0, 2000);
      expect(corpo, nome).toMatch(/salarioRestritoNoModulo\(a\.ctx, "dp2_colaboradores"/);
    }
  });

  it("a competência, a lista de competências e as rotas de arquivo", () => {
    expect(ler("src", "app", "(app)", "dp2", "competencia", "[id]", "page.tsx")).toMatch(/salarioRestrito\(ctx, setor, comp\.companyId\)/);
    expect(ler("src", "components", "dp2", "TelaDeCompetencias.tsx")).toMatch(/salarioRestrito\(tela\.ctx, tela\.setores, tela\.empresa\.id\)/);
    expect(ler("src", "lib", "dp2", "saidas.ts")).toMatch(/salarioRestritoNoModulo\(ctx, MODULOS_DA_COMPETENCIA, comp\.companyId\)/);
    for (const rota of ["documentos", "quitacao", "ficha-financeira", "informe-rendimentos", "cadastrais"]) {
      expect(ler("src", "app", "api", "dp2", rota, "route.ts"), rota).toMatch(/salarioRestritoNoModulo\(ctx, "dp2_colaboradores"/);
    }
  });
});
