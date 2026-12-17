import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// A etapa 4 do DP único (07/12/2026, MIG-1173, decisão 6): por padrão o DP
// calcula a folha do próprio escritório. A empresa do escritório entra no DP
// como as clientes, e a equipe interna é o quadro dela.

const consultas: { where: Record<string, unknown> }[] = [];
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    person: { findMany: vi.fn(async (args: { where: Record<string, unknown> }) => (consultas.push(args), [])) },
    dp2Transferencia: { findMany: vi.fn(async () => []) },
    dp2Rescisao: { findMany: vi.fn(async () => []) },
  }),
}));

const { colaboradoresDaEmpresa, colaboradoresDaCompetencia } = await import("@/lib/dp2/servidor");

const RAIZ = process.cwd();
function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = path.join(dir, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : [caminho];
  });
}

describe("DP único, etapa 4: a empresa do escritório na folha", () => {
  it("o DP não deixa mais a equipe interna de fora (nenhum `isInternal: false` nas consultas do DP)", () => {
    const doDp = [...arquivos(path.join(RAIZ, "src", "lib", "dp2")), ...arquivos(path.join(RAIZ, "src", "app", "(app)", "dp"))].filter(
      (f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)
    );
    const comFiltro = doDp.filter((f) => /isInternal:\s*false/.test(readFileSync(f, "utf8"))).map((f) => path.relative(RAIZ, f));
    expect(comFiltro).toEqual([]);
  }, 30_000);

  it("a lista e a folha do mês da empresa trazem a equipe (a consulta não olha `isInternal`)", async () => {
    await colaboradoresDaEmpresa("t1", "escritorio");
    await colaboradoresDaCompetencia("t1", "escritorio", 2026, 12);
    expect(consultas.length).toBeGreaterThanOrEqual(2);
    for (const c of consultas) {
      expect(c.where).toMatchObject({ tenantId: "t1", currentCompanyId: "escritorio", type: "COLABORADOR" });
      expect(c.where).not.toHaveProperty("isInternal");
    }
  });

  it("o escritório novo nasce com a empresa do escritório", () => {
    const s = readFileSync(path.join(RAIZ, "src", "app", "(app)", "admin", "workspaces", "actions.ts"), "utf8");
    expect(s).toMatch(/criarEmpresaDoEscritorio\(id, \{ nome: name, cnpj \}\)/);
    const criar = readFileSync(path.join(RAIZ, "src", "lib", "empresas", "doEscritorioServidor.ts"), "utf8");
    expect(criar).toMatch(/isOfficeCompany: true/);
  });

  it("na empresa do escritório, o salário da equipe é campo sensível (lista, contrato e a gravação)", () => {
    // Desde 09/12/2026 (MEL-1280) a tela é uma pasta: a página e o contrato em arquivos próprios.
    const pasta = path.join(RAIZ, "src", "app", "(app)", "dp", "colaboradores");
    const tela = readFileSync(path.join(pasta, "page.tsx"), "utf8");
    expect(readFileSync(path.join(pasta, "ContratoDoColaborador.tsx"), "utf8")).toMatch(/acao=\{tela\.podeAgir && !escondeSalario \? salvarVinculoAction : undefined\}/);
    // Desde 08/12/2026 a regra mora em src/lib/dp2/salarioRestrito.ts (a equipe
    // do escritório e quem entra só pelo "Também em…"); os perfis estão no teste de lá.
    expect(tela).toMatch(/const restrito = await salarioRestrito\(tela\.ctx, "dp2_colaboradores", tela\.setores, tela\.empresa\.id\)/);
    expect(tela).toMatch(/const escondeSalario = restrito !== null/);
    const acoes = readFileSync(path.join(RAIZ, "src", "app", "(app)", "dp", "actions.ts"), "utf8");
    expect(acoes).toMatch(/salarioRestritoNoModulo\(a\.ctx, "dp2_colaboradores", pessoa\.currentCompanyId\)/);
    const regra = readFileSync(path.join(RAIZ, "src", "lib", "dp2", "salarioRestritoServidor.ts"), "utf8");
    expect(regra).toMatch(/empresasDoEscritorio\(ctx\.tenantId\)\)\.includes\(companyId\)/);
    expect(regra).toMatch(/canViewSensitiveField\(ctx, "SALARIO"\)/);
  });
});
