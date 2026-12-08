// Prévia da etapa 2 do DP único (07/12/2026, MIG-1173, docs/DP-UNICO.md).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/dp-unico-etapa-2.ts --previa
//
// Só lê. Quem grava é a migration 20261208010000_dp_unico_etapa_2
// (`npx prisma migrate deploy`, nunca `db push`). Rode a prévia ANTES da
// migration, para ver o que ela vai fazer em cada escritório, e DEPOIS, para
// conferir: a parte "A migration faz" volta zerada.
//
// A segunda parte, "Para conferir", não é a migration: é o que muda com o
// código novo (as telas do DP 2 que passam a aparecer ligadas, quem tem
// contrato e quem não tem) e o que a etapa 5 vai apagar do DP atual.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

const QUADRO = "recrutamento_colaboradores_clientes";
const COLABORADORES = "dp2_colaboradores";

/** As telas do DP 2 no catálogo (nascem ligadas desde a etapa 2). */
const TELAS_DO_DP2 = [
  "dp2_painel",
  "dp2_competencia",
  "dp2_colaboradores",
  "dp2_ferias",
  "dp2_decimo",
  "dp2_rescisoes",
  "dp2_esocial",
  "dp2_configuracao",
  "dp2_tabelas",
  "dp2_rubricas",
  "dp2_convencoes",
  "dp2_calculos",
];

/** As tabelas do DP atual que as telas e os leitores deixaram de ler nesta etapa. */
const DO_DP_ATUAL = ["vacations", "absences", "terminations", "termination_checks", "exames_admissionais"];

if (!process.argv.includes("--previa")) {
  console.log("Uso: npx tsx --env-file=.env scripts/dp-unico-etapa-2.ts --previa");
  console.log("Este script só lê. Quem grava é a migration 20261208010000_dp_unico_etapa_2.");
  process.exit(0);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  const n = async (sql: string, ...params: unknown[]): Promise<number> => {
    const [linha] = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(sql, ...params);
    return Number(linha?.n ?? 0);
  };
  const codigos = async (sql: string, ...params: unknown[]): Promise<string[]> =>
    (await prisma.$queryRawUnsafe<{ c: string }[]>(sql, ...params)).map((l) => l.c);

  const tenants = await prisma.tenant.findMany({ select: { id: true, name: true } });
  let aFazerNoTotal = 0;

  for (const t of tenants) {
    console.log(`\n━━ Escritório ${t.name} (${t.id}) ━━`);

    // ─── O que a migration faz ───────────────────────────────────────────────
    const tambemEm = await codigos(
      "SELECT l.sectorCode c FROM tenant_module_sectors l WHERE l.tenantId = ? AND l.moduleCode = ? AND l.sectorCode <> 'dp' AND NOT EXISTS (SELECT 1 FROM tenant_module_sectors l2 WHERE l2.tenantId = l.tenantId AND l2.moduleCode = ? AND l2.sectorCode = l.sectorCode) ORDER BY l.sectorCode",
      t.id,
      QUADRO,
      COLABORADORES
    );
    const transferido = await codigos(
      "SELECT tm.sectorCode c FROM tenant_modules tm WHERE tm.tenantId = ? AND tm.moduleCode = ? AND tm.sectorCode IS NOT NULL AND tm.sectorCode NOT IN ('dp', 'dp2') AND NOT EXISTS (SELECT 1 FROM tenant_module_sectors l2 WHERE l2.tenantId = tm.tenantId AND l2.moduleCode = ? AND l2.sectorCode = tm.sectorCode)",
      t.id,
      QUADRO,
      COLABORADORES
    );
    const desligamentos = await n(
      "SELECT COUNT(*) n FROM people p JOIN dp2_rescisoes r ON r.personId = p.id AND r.tenantId = p.tenantId WHERE p.tenantId = ? AND p.dismissalDate IS NULL",
      t.id
    );
    const divergentes = await n(
      "SELECT COUNT(*) n FROM people p JOIN dp2_rescisoes r ON r.personId = p.id AND r.tenantId = p.tenantId WHERE p.tenantId = ? AND p.dismissalDate IS NOT NULL AND DATE(p.dismissalDate) <> r.desligamento",
      t.id
    );
    console.log("  A migration faz:");
    console.log(`    "Também em" do Quadro → Colaboradores do DP ... ${tambemEm.length}${tambemEm.length ? `: ${tambemEm.join(", ")}` : ""}`);
    console.log(`    setor do Quadro transferido → "Também em" ...... ${transferido.length}${transferido.length ? `: ${transferido.join(", ")}` : ""}`);
    console.log(`    desligamento da rescisão gravado na ficha ...... ${desligamentos}`);
    if (divergentes > 0) console.log(`      ! ${divergentes} ficha(s) com data de desligamento diferente da rescisão gravada: ficam como estão; confira à mão.`);
    const aFazer = tambemEm.length + transferido.length + desligamentos;
    aFazerNoTotal += aFazer;

    // ─── Para conferir (não é a migration) ──────────────────────────────────
    const desligadas = await codigos(
      `SELECT moduleCode c FROM tenant_modules WHERE tenantId = ? AND enabled = false AND moduleCode IN (${TELAS_DO_DP2.map(() => "?").join(",")}) ORDER BY moduleCode`,
      t.id,
      ...TELAS_DO_DP2
    );
    const semLinha = await codigos(
      `SELECT x.c FROM (${TELAS_DO_DP2.map(() => "SELECT ? c").join(" UNION ALL ")}) x WHERE NOT EXISTS (SELECT 1 FROM tenant_modules tm WHERE tm.tenantId = ? AND tm.moduleCode = x.c)`,
      ...TELAS_DO_DP2,
      t.id
    );
    const comContrato = await n("SELECT COUNT(*) n FROM dp2_vinculos WHERE tenantId = ?", t.id);
    const ativosSemContrato = await n(
      "SELECT COUNT(*) n FROM people p WHERE p.tenantId = ? AND p.type = 'COLABORADOR' AND p.active = true AND p.employmentStatus <> 'DESLIGADO' AND p.currentCompanyId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dp2_vinculos v WHERE v.personId = p.id)",
      t.id
    );
    console.log("  Para conferir (o código novo, não a migration):");
    console.log(`    telas do DP 2 que passam a aparecer ligadas (sem linha em tenant_modules): ${semLinha.length ? semLinha.join(", ") : "nenhuma"}`);
    if (desligadas.length) console.log(`    telas do DP 2 desligadas à mão (continuam desligadas): ${desligadas.join(", ")}`);
    console.log(`    colaboradores com contrato no DP: ${comContrato}; ativos com empresa e sem contrato (fora do cálculo): ${ativosSemContrato}`);
    const restos: string[] = [];
    for (const tabela of DO_DP_ATUAL) {
      try {
        const q = await n(`SELECT COUNT(*) n FROM \`${tabela}\` WHERE tenantId = ?`, t.id);
        if (q > 0) restos.push(`${tabela}: ${q}`);
      } catch {
        // Tabela já apagada (etapa 5) ou ainda inexistente: fora da conta.
      }
    }
    console.log(`    linhas do DP atual que ninguém mais lê (a etapa 5 apaga, sem backup): ${restos.length ? restos.join(", ") : "nenhuma"}`);
  }

  console.log(`\nA fazer pela migration, somando os escritórios: ${aFazerNoTotal}.`);
  console.log("Prévia: nada foi gravado.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
