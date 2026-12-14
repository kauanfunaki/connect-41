// Prévia da etapa 1 do DP único (07/12/2026, MIG-1173, docs/DP-UNICO.md).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/dp-unico-etapa-1.ts --previa
//
// Só lê. Quem grava é a migration 20261207180000_dp_unico_etapa_1
// (`npx prisma migrate deploy`, nunca `db push`). Rode a prévia ANTES da
// migration, para ver o que ela vai fazer em cada escritório, e DEPOIS, para
// conferir: a parte "A migration faz" volta zerada.
//
// A segunda parte, "Fica no DP 2 até a etapa 5", é o que ainda aponta para o
// setor `dp2` e a migration não mexe — configuração do setor (menu, Geral,
// quadros, agenda) e dados (quadros, cartões, gatilhos, pastas). Serve para
// decidir o que refazer no DP à mão agora e para a lista de dependências da
// etapa 5, antes de o setor sair.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

const DE = "dp2";
const PARA = "dp";

/** As tabelas com código de setor que a migration não toca: tabela e coluna. */
const FICA_NO_DP2: readonly [string, string][] = [
  // As linhas do próprio setor que a migration copiou e deixou (etapa 5 apaga).
  ["tenant_modules", "sectorCode"],
  ["tenant_module_sectors", "sectorCode"],
  ["company_services", "sectorCode"],
  ["sector_menu_orders", "sectorCode"],
  ["sector_menu_views", "sectorCode"],
  ["sector_task_views", "sectorCode"],
  ["sector_agenda_views", "sectorCode"],
  ["sector_home_cards", "sectorCode"],
  ["user_home_cards", "sectorCode"],
  ["quadros_bloqueados_por_setor", "sectorCode"],
  ["spaces", "sectorCode"],
  ["pipelines", "sectorCode"],
  ["tags", "sectorCode"],
  ["custom_fields", "sectorCode"],
  ["modelos_de_tarefa", "sectorCode"],
  ["gatilhos_do_quadro", "sectorCode"],
  ["aberturas_automaticas", "sectorCode"],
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
  ["assessment_links", "sectorCode"],
  ["assessment_templates", "sectorCode"],
  ["client_requests", "sectorCode"],
  ["client_announcements", "sectorCode"],
  ["service_request_subjects", "sectorCode"],
  ["service_requests", "sectorCode"],
  ["handoffs", "fromSector"],
  ["handoff_sectors", "sectorCode"],
  ["helpdesk_requester_sectors", "sectorCode"],
  ["helpdesk_tickets", "requesterSectorCode"],
  ["helpdesk_tickets", "handlingSectorCode"],
  ["helpdesk_ticket_sectors", "sectorCode"],
  ["agent_proposals", "sectorCode"],
  ["atendimento_ciclos", "sectorCode"],
  ["atendimento_mensagens_padrao", "sectorCode"],
  ["academia_resultados", "sectorCode"],
];

if (!process.argv.includes("--previa")) {
  console.log("Uso: npx tsx --env-file=.env scripts/dp-unico-etapa-1.ts --previa");
  console.log("Este script só lê. Quem grava é a migration 20261207180000_dp_unico_etapa_1.");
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
    const setores = await prisma.sector.findMany({
      where: { tenantId: t.id, code: { in: [DE, PARA] } },
      select: { code: true, label: true, active: true, hrCompanies: true, companyFocus: true, screenSwaps: true, icon: true },
    });
    const dp2 = setores.find((s) => s.code === DE);
    const dp = setores.find((s) => s.code === PARA);
    const doDp2 = await n(
      "SELECT COUNT(*) n FROM user_sectors us JOIN users u ON u.id = us.userId WHERE u.tenantId = ? AND us.sectorCode = ?",
      t.id,
      DE
    );
    const modulosLigados = await codigos(
      "SELECT moduleCode c FROM tenant_modules WHERE tenantId = ? AND moduleCode LIKE 'dp2\\_%' AND enabled = true ORDER BY moduleCode",
      t.id
    );
    if (!dp2 && doDp2 === 0 && modulosLigados.length === 0) continue;

    console.log(`\n━━ Escritório ${t.name} (${t.id}) ━━`);
    console.log(`  Setor DP 2: ${dp2 ? `"${dp2.label}", ${dp2.active ? "ativo" : "inativo"}` : "não existe"}`);
    console.log(`  Setor DP:   ${dp ? `"${dp.label}", ${dp.active ? "ativo" : "inativo"}` : "não existe"}`);
    console.log(`  Pessoas no setor DP 2: ${doDp2}`);
    console.log(`  Telas do DP 2 ligadas na tabela de módulos: ${modulosLigados.length ? modulosLigados.join(", ") : "nenhuma (os Cálculos nascem ligados pelo catálogo)"}`);

    // ─── O que a migration faz ───────────────────────────────────────────────
    const criarDp = dp2 && !dp ? 1 : 0;
    const ativarDp = dp2?.active && dp && !dp.active ? 1 : 0;
    const telaDoDp2JaNoDp = await n(
      "SELECT (SELECT COUNT(*) FROM tenant_module_sectors WHERE tenantId = ? AND moduleCode LIKE 'dp2\\_%' AND sectorCode = ?) + (SELECT COUNT(*) FROM tenant_modules WHERE tenantId = ? AND moduleCode LIKE 'dp2\\_%' AND sectorCode = ?) n",
      t.id,
      PARA,
      t.id,
      PARA
    );
    const copiarRegra = dp && dp2 && dp.hrCompanies === null && dp2.hrCompanies !== null && telaDoDp2JaNoDp === 0 ? 1 : 0;
    const ganhamDp = await n(
      "SELECT COUNT(*) n FROM user_sectors us JOIN users u ON u.id = us.userId WHERE u.tenantId = ? AND us.sectorCode = ? AND NOT EXISTS (SELECT 1 FROM user_sectors u2 WHERE u2.userId = us.userId AND u2.sectorCode = ?)",
      t.id,
      DE,
      PARA
    );
    const ativosGanhamDp = await n(
      "SELECT COUNT(*) n FROM user_sectors us JOIN users u ON u.id = us.userId WHERE u.tenantId = ? AND u.active = true AND us.sectorCode = ? AND NOT EXISTS (SELECT 1 FROM user_sectors u2 WHERE u2.userId = us.userId AND u2.sectorCode = ?)",
      t.id,
      DE,
      PARA
    );
    const telasDoDp2NoDp2 = await codigos(
      "SELECT moduleCode c FROM tenant_modules WHERE tenantId = ? AND moduleCode LIKE 'dp2\\_%' AND sectorCode = ? ORDER BY moduleCode",
      t.id,
      DE
    );
    const outrasNoDp2 = await codigos(
      "SELECT tm.moduleCode c FROM tenant_modules tm WHERE tm.tenantId = ? AND tm.sectorCode = ? AND tm.moduleCode NOT LIKE 'dp2\\_%' AND NOT EXISTS (SELECT 1 FROM tenant_module_sectors l WHERE l.tenantId = tm.tenantId AND l.moduleCode = tm.moduleCode AND l.sectorCode = ?) ORDER BY tm.moduleCode",
      t.id,
      DE,
      PARA
    );
    const ligacoes = await codigos(
      "SELECT l.moduleCode c FROM tenant_module_sectors l WHERE l.tenantId = ? AND l.sectorCode = ? AND NOT EXISTS (SELECT 1 FROM tenant_module_sectors l2 WHERE l2.tenantId = l.tenantId AND l2.moduleCode = l.moduleCode AND l2.sectorCode = ?) ORDER BY l.moduleCode",
      t.id,
      DE,
      PARA
    );
    const servicos = await n(
      "SELECT COUNT(*) n FROM company_services cs WHERE cs.tenantId = ? AND cs.sectorCode = ? AND NOT EXISTS (SELECT 1 FROM company_services c2 WHERE c2.companyId = cs.companyId AND c2.sectorCode = ?)",
      t.id,
      DE,
      PARA
    );
    const servicosNosDois = await n(
      "SELECT COUNT(*) n FROM company_services cs JOIN company_services c2 ON c2.companyId = cs.companyId AND c2.sectorCode = ? WHERE cs.tenantId = ? AND cs.sectorCode = ? AND NOT (cs.responsibleUserId <=> c2.responsibleUserId)",
      PARA,
      t.id,
      DE
    );

    console.log("  A migration faz:");
    console.log(`    criar o setor DP ........................ ${criarDp}`);
    console.log(`    ativar o setor DP ....................... ${ativarDp}`);
    console.log(`    copiar a regra do RH do DP 2 para o DP .. ${copiarRegra}${copiarRegra ? ` (${dp2!.hrCompanies})` : ""}`);
    if (dp && dp2 && dp.hrCompanies !== dp2.hrCompanies && !copiarRegra) {
      console.log(`      ! regras diferentes e não copiadas: DP "${dp.hrCompanies ?? "TODAS"}", DP 2 "${dp2.hrCompanies ?? "TODAS"}". Quem é dos dois soma as duas.`);
    }
    console.log(`    dar o DP a quem é do DP 2 ............... ${ganhamDp} (${ativosGanhamDp} ativos)`);
    console.log(`    tela do DP 2 transferida ao dp2 → DP .... ${telasDoDp2NoDp2.length}${telasDoDp2NoDp2.length ? `: ${telasDoDp2NoDp2.join(", ")}` : ""}`);
    console.log(`    outra tela do dp2 ganha o DP (Também em)  ${outrasNoDp2.length}${outrasNoDp2.length ? `: ${outrasNoDp2.join(", ")}` : ""}`);
    console.log(`    "Também em" do DP 2 copiado para o DP ... ${ligacoes.length}${ligacoes.length ? `: ${ligacoes.join(", ")}` : ""}`);
    console.log(`    serviço DP 2 da empresa copiado como DP . ${servicos}`);
    if (servicosNosDois > 0) console.log(`      ! ${servicosNosDois} empresa(s) com serviço DP e DP 2 de responsáveis diferentes: ficam os dois (o sino prefere o do DP 2).`);
    const aFazer = criarDp + ativarDp + copiarRegra + ganhamDp + telasDoDp2NoDp2.length + outrasNoDp2.length + ligacoes.length + servicos;
    aFazerNoTotal += aFazer;

    // ─── O que fica no DP 2 até a etapa 5 ───────────────────────────────────
    const fica: string[] = [];
    for (const [tabela, coluna] of FICA_NO_DP2) {
      try {
        const q = await n(`SELECT COUNT(*) n FROM \`${tabela}\` WHERE tenantId = ? AND \`${coluna}\` = ?`, t.id, DE);
        if (q > 0) fica.push(`${tabela}.${coluna}: ${q}`);
      } catch {
        // Tabela sem `tenantId` ou ainda inexistente (migration atrás): fora da conta.
      }
    }
    const origem = await n("SELECT COUNT(*) n FROM users WHERE tenantId = ? AND originSectorCode = ?", t.id, DE);
    if (origem > 0) fica.push(`users.originSectorCode: ${origem} (vale como DP no código)`);
    if (dp && dp2) {
      if (dp.companyFocus !== dp2.companyFocus) fica.push(`faixa "Trabalhando em": DP ${dp.companyFocus ?? "padrão"}, DP 2 ${dp2.companyFocus ?? "padrão"}`);
      if ((dp.screenSwaps ?? "") !== (dp2.screenSwaps ?? "")) fica.push("trocas de tela do Geral diferentes entre DP e DP 2");
    }
    const ordemDoDp = await n("SELECT COUNT(*) n FROM sector_menu_orders WHERE tenantId = ? AND sectorCode = ?", t.id, PARA);
    console.log("  Fica no DP 2 até a etapa 5 (a migration não mexe):");
    if (fica.length === 0) console.log("    nada");
    for (const f of fica) console.log(`    ${f}`);
    if (ordemDoDp > 0) console.log('  ! O DP tem ordem de menu salva: as telas do DP 2 entram no fim. Use "Restaurar padrão" em Setores e módulos › DP › Organizar menu.');
  }

  console.log(`\nA fazer pela migration, somando os escritórios: ${aFazerNoTotal}.`);
  console.log("Prévia: nada foi gravado.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
