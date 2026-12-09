import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A etapa 5 do DP único (07/12/2026, MIG-1173): saem as telas e as tabelas do
// DP atual (sem backup, decisão do Kauan de 07/12 à noite: só dado de teste),
// e o setor DP 2 é desativado. Ficam as tabelas de Treinamentos, Avaliações e
// Escalas (decisão 3), as horas extras (a aprovação) e a admissão digital.
// Perfis simulados de um setor só (a conta do Kauan é admin e vê tudo).

const h = vi.hoisted(() => ({ headers: new Map<string, string>() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headers.get(k) ?? null }) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setorDoModulo: vi.fn(), setoresDoModulo: vi.fn() }));

const { getAuthContext } = await import("./context");
const { alcancaModulo } = await import("./modulo");
const { MODULE_CATALOG, MODULE_ROUTES } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");

const RAIZ = process.cwd();
const ler = (...p: string[]) => readFileSync(path.join(RAIZ, ...p), "utf8");
function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = path.join(dir, nome);
    if (statSync(caminho).isDirectory()) return nome === "generated" ? [] : arquivos(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

const CAEM = [
  ["SalaryChange", "salary_changes", "salaryChange"],
  ["Vacation", "vacations", "vacation"],
  ["Absence", "absences", "absence"],
  ["Termination", "terminations", "termination"],
  ["TerminationCheck", "termination_checks", "terminationCheck"],
  ["TenantRescisaoConfig", "tenant_rescisao_configs", "tenantRescisaoConfig"],
  ["CompanyRescisaoConfig", "company_rescisao_configs", "companyRescisaoConfig"],
  ["PayrollCompetency", "payroll_competencies", "payrollCompetency"],
  ["PayrollEntry", "payroll_entries", "payrollEntry"],
  ["BenefitCatalog", "benefit_catalogs", "benefitCatalog"],
  ["BenefitAssignment", "benefit_assignments", "benefitAssignment"],
  ["ExameAdmissional", "exames_admissionais", "exameAdmissional"],
] as const;
const FICAM = ["trainings", "training_classes", "training_participants", "competencies", "evaluation_cycles", "evaluations", "evaluation_scores", "work_shifts", "schedule_entries", "overtime_entries", "admissao_links"];

async function quem(setores: string[]) {
  h.headers = new Map([
    ["x-user-id", "u1"],
    ["x-tenant-id", ""],
    ["x-user-role", "SECTOR_USER"],
    ["x-user-sectors", setores.join(",")],
  ]);
  return getAuthContext();
}
const setoresDaTela = (code: string) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), []);
};

beforeEach(() => {
  h.headers = new Map();
});

describe("DP único, etapa 5: a saída do DP atual", () => {
  it("Admissões e Afastamentos saíram do catálogo; as telas sem par ficam", () => {
    const codigos = MODULE_CATALOG.map((m) => m.code);
    expect(codigos).not.toContain("dp_colaboradores");
    expect(codigos).not.toContain("dp_afastamentos");
    for (const c of ["dp_horas_extras", "dp_escalas", "dp_treinamentos", "dp_avaliacoes"]) expect(codigos).toContain(c);
    for (const r of ["/admissoes", "/afastamentos"]) expect(Object.values(MODULE_ROUTES)).not.toContain(r);
  });

  it("os endereços antigos levam ao par no DP", () => {
    const config = ler("next.config.ts");
    for (const [de, para] of [
      ["/admissoes", "/dp2/colaboradores"],
      ["/ferias", "/dp2/ferias"],
      ["/desligamentos", "/dp2/rescisoes"],
      // O afastamento abre o eSocial filtrado no S-2230 (08/12/2026, BUG-1273).
      ["/afastamentos", "/dp2/esocial?tipo=S-2230"],
      ["/colaboradores", "/dp2/colaboradores"],
    ]) {
      expect(config).toContain(`{ source: "${de}", destination: "${para}", permanent: false }`);
    }
  });

  it("o link salvo com a aba das Admissões leva à tela da aba, antes da regra geral (BUG-1273)", async () => {
    const { default: nextConfig } = await import("../../../next.config");
    const regras = ((await nextConfig.redirects?.()) ?? []).filter((r) => r.source === "/admissoes");
    const daAba = (aba: string) => regras.find((r) => r.has?.some((h) => h.type === "query" && h.key === "aba" && h.value === aba))?.destination;
    expect(daAba("ferias")).toBe("/dp2/ferias");
    expect(daAba("desligamentos")).toBe("/dp2/rescisoes");
    expect(daAba("afastamentos")).toBe("/dp2/esocial?tipo=S-2230");
    // A geral, sem `has`, vem depois das da aba: a primeira que casa vale.
    const geral = regras.findIndex((r) => !r.has);
    expect(regras[geral].destination).toBe("/dp2/colaboradores");
    expect(regras.slice(0, geral).length).toBe(3);
  });

  it("o schema não tem mais os modelos do DP atual, e ninguém os lê", () => {
    const schema = ler("prisma", "schema.prisma");
    for (const [modelo, tabela] of CAEM) {
      expect(schema, modelo).not.toMatch(new RegExp(`^model ${modelo} \\{`, "m"));
      expect(schema, tabela).not.toContain(`@@map("${tabela}")`);
    }
    for (const tabela of FICAM) expect(schema, tabela).toContain(`@@map("${tabela}")`);
    const leitores = [...arquivos(path.join(RAIZ, "src")), ...arquivos(path.join(RAIZ, "scripts"))].filter((f) => {
      const s = readFileSync(f, "utf8");
      return CAEM.some(([, , delegado]) => new RegExp(`\\.${delegado}\\.(find|create|update|delete|upsert|count|group|aggregate)`).test(s));
    });
    expect(leitores.map((f) => path.relative(RAIZ, f))).toEqual([]);
  }, 60_000); // varre src e scripts inteiros: com a suíte toda rodando junto, passa dos 5 s.

  it("a migration apaga só as tabelas que caem, sem backup, e é a última do DP único", () => {
    const sql = ler("prisma", "migrations", "20261208013000_dp_unico_etapa_5_apagar", "migration.sql");
    const apagadas = [...sql.matchAll(/^DROP TABLE IF EXISTS `(\w+)`;/gm)].map((m) => m[1]).sort();
    expect(apagadas).toEqual(CAEM.map(([, t]) => t).sort());
    for (const t of FICAM) expect(sql).not.toMatch(new RegExp(`DROP TABLE IF EXISTS \`${t}\``));
    expect(sql).toMatch(/SEM BACKUP/);
    const migrations = readdirSync(path.join(RAIZ, "prisma", "migrations")).filter((m) => m.includes("dp_unico")).sort();
    expect(migrations.at(-1)).toBe("20261208013000_dp_unico_etapa_5_apagar");
  });

  it("o setor DP 2 é desativado e o que era dele passa ao DP", () => {
    const sql = ler("prisma", "migrations", "20261208012000_dp_unico_etapa_5_setor", "migration.sql");
    expect(sql).toContain("UPDATE `sectors` SET `active` = false");
    expect(sql).toContain("DELETE FROM `user_sectors` WHERE `sectorCode` = 'dp2';");
    expect(sql).toContain("DELETE FROM `company_services` WHERE `sectorCode` = 'dp2';");
    expect(sql).not.toMatch(/DELETE FROM `(pipelines|spaces|tags|custom_fields)`/);
  });

  it("só do DP, só do DP 2 (token antigo) e de outro setor, nas telas que ficaram", async () => {
    const telas = MODULE_CATALOG.filter((m) => m.sectorCode === "dp").map((m) => m.code);
    expect(telas.length).toBeGreaterThan(12);
    const dp = await quem(["dp"]);
    const dp2 = await quem(["dp2"]);
    const bpo = await quem(["bpo"]);
    for (const c of telas) {
      expect(alcancaModulo(dp, setoresDaTela(c), true, "ver"), c).toBe(true);
      expect(alcancaModulo(dp2, setoresDaTela(c), true, "ver"), c).toBe(true);
      expect(alcancaModulo(bpo, setoresDaTela(c), true, "ver"), c).toBe(false);
    }
  });
});
