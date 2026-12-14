// Prévia da etapa 5 do DP único (07/12/2026, MIG-1173, docs/DP-UNICO.md).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/dp-unico-etapa-5.ts --previa
//
// Só lê. Quem grava são as migrations 20261208012000_dp_unico_etapa_5_setor (o
// fim do setor DP 2) e 20261208013000_dp_unico_etapa_5_apagar (as tabelas do
// DP atual, SEM backup — decisão do Kauan, 07/12 à noite: só dado de teste).
// Rode antes das duas, para ver o que vai acontecer, e depois: o que era do
// DP 2 vira zero (fora o que colidiu, listado) e as tabelas não existem mais.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

/** O que a migration do setor passa do `dp2` ao `dp`: tabela e coluna. */
const DO_DP2: readonly [string, string][] = [
  ["sector_menu_orders", "sectorCode"],
  ["sector_menu_views", "sectorCode"],
  ["sector_task_views", "sectorCode"],
  ["sector_agenda_views", "sectorCode"],
  ["sector_home_cards", "sectorCode"],
  ["user_home_cards", "sectorCode"],
  ["quadros_bloqueados_por_setor", "sectorCode"],
  ["helpdesk_requester_sectors", "sectorCode"],
  ["tenant_modules", "sectorCode"],
  ["tenant_module_sectors", "sectorCode"],
  ["company_services", "sectorCode"],
  ["users", "originSectorCode"],
  ["spaces", "sectorCode"],
  ["pipelines", "sectorCode"],
  ["tags", "sectorCode"],
  ["custom_fields", "sectorCode"],
  ["aberturas_automaticas", "sectorCode"],
  ["modelos_de_tarefa", "sectorCode"],
  ["gatilhos_do_quadro", "sectorCode"],
  ["recurring_obligations", "sectorCode"],
  ["modelos_de_obrigacao", "sectorCode"],
  ["meetings", "sectorCode"],
  ["agenda_registros", "sectorCode"],
  ["manual_documents", "sectorCode"],
  ["bpo_credentials", "sectorCode"],
  ["drive_folder_sectors", "sectorCode"],
  ["drive_template_folder_sectors", "sectorCode"],
  ["flow_folders", "sectorCode"],
  ["vagas", "sectorCode"],
  ["client_requests", "sectorCode"],
  ["service_requests", "sectorCode"],
  ["handoffs", "fromSector"],
  ["handoff_sectors", "sectorCode"],
  ["helpdesk_tickets", "handlingSectorCode"],
  ["atendimento_ciclos", "sectorCode"],
];

/** Conteúdo com chave única que inclui o setor: com a mesma chave no DP, a linha fica no `dp2`. */
const COLIDE: readonly [string, string][] = [
  ["spaces", "name"],
  ["pipelines", "systemKey"],
  ["tags", "name"],
  ["aberturas_automaticas", "origem"],
];

/** As tabelas que a migration de apagar derruba. */
const CAEM = [
  "salary_changes",
  "vacations",
  "absences",
  "terminations",
  "termination_checks",
  "tenant_rescisao_configs",
  "company_rescisao_configs",
  "payroll_competencies",
  "payroll_entries",
  "benefit_catalogs",
  "benefit_assignments",
  "exames_admissionais",
];

if (!process.argv.includes("--previa")) {
  console.log("Uso: npx tsx --env-file=.env scripts/dp-unico-etapa-5.ts --previa");
  process.exit(0);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  const n = async (sql: string, ...params: unknown[]): Promise<number | null> => {
    try {
      const [linha] = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(sql, ...params);
      return Number(linha?.n ?? 0);
    } catch {
      return null; // tabela que não existe mais (a etapa 5 já rodou)
    }
  };
  const tenants = await prisma.tenant.findMany({ select: { id: true, name: true } });

  for (const t of tenants) {
    console.log(`\n━━ Escritório ${t.name} (${t.id}) ━━`);
    const setor = await prisma.sector.findFirst({ where: { tenantId: t.id, code: "dp2" }, select: { active: true, label: true } });
    console.log(`  Setor DP 2: ${setor ? `"${setor.label}", ${setor.active ? "ativo (a migration desativa)" : "desativado"}` : "não existe"}`);
    const doSetor = await n("SELECT COUNT(*) n FROM user_sectors us JOIN users u ON u.id = us.userId WHERE u.tenantId = ? AND us.sectorCode = 'dp2'", t.id);
    if (doSetor) console.log(`  user_sectors no DP 2: ${doSetor} (saem; já são do DP desde a etapa 1)`);

    const passa: string[] = [];
    for (const [tabela, coluna] of DO_DP2) {
      if (tabela === "user_sectors") continue;
      const q = await n(`SELECT COUNT(*) n FROM \`${tabela}\` WHERE tenantId = ? AND \`${coluna}\` = 'dp2'`, t.id);
      if (q) passa.push(`${tabela}.${coluna}: ${q}`);
    }
    console.log("  Passa do DP 2 ao DP:");
    console.log(passa.length ? passa.map((p) => `    ${p}`).join("\n") : "    nada");

    const ficam: string[] = [];
    for (const [tabela, chave] of COLIDE) {
      const q = await n(
        `SELECT COUNT(*) n FROM \`${tabela}\` a JOIN \`${tabela}\` b ON b.tenantId = a.tenantId AND b.sectorCode = 'dp' AND b.\`${chave}\` <=> a.\`${chave}\` WHERE a.tenantId = ? AND a.sectorCode = 'dp2'`,
        t.id
      );
      if (q) ficam.push(`${tabela}: ${q} com a mesma chave (${chave}) no DP — ficam no dp2 para juntar à mão`);
    }
    if (ficam.length) {
      console.log("  ! Colisões:");
      for (const f of ficam) console.log(`    ${f}`);
    }

    const somem: string[] = [];
    for (const tabela of CAEM) {
      const q = await n(`SELECT COUNT(*) n FROM \`${tabela}\` WHERE tenantId = ?`, t.id);
      if (q === null) somem.push(`${tabela}: já apagada`);
      else if (q > 0) somem.push(`${tabela}: ${q}`);
    }
    console.log("  Apagado sem backup pela migration 20261208013000 (o DP atual):");
    console.log(somem.length ? somem.map((s) => `    ${s}`).join("\n") : "    nada");
  }

  console.log("\nPrévia: nada foi gravado.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
