// Põe a equipe do escritório no quadro da empresa do escritório (MEL-1141,
// alternativa A do ponto 2): as fichas internas (Person.isInternal) sem
// empresa passam a ter a empresa marcada como do escritório
// (Company.isOfficeCompany), e aparecem nos Colaboradores do DP.
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/equipe-na-empresa-do-escritorio.ts                  # prévia, não grava
//   npx tsx --env-file=.env scripts/equipe-na-empresa-do-escritorio.ts --aplicar
//   ... --empresa=<id>       quando o escritório tem mais de uma empresa marcada
//   ... --recrutamento       liga também o Recrutamento aos Colaboradores ("Também em…")
//
// Passo a passo:
//   1. a migration 20261207130000_contatos_e_empresa_do_escritorio aplicada
//      (`npx prisma migrate deploy`, nunca `db push`);
//   2. o administrador marca a empresa do escritório na ficha da empresa
//      ("Empresa do escritório", na Visão geral) — se ela não existir, cadastra;
//   3. a prévia deste script; depois, com --aplicar.
//
// Fica como está quem já tem outra empresa na ficha: a prévia conta, e a
// troca é à mão. A lista /pessoas (equipe) continua aberta, com o aviso,
// enquanto alguém da equipe estiver fora da empresa do escritório.
//
// --recrutamento: os Colaboradores passaram do Recrutamento para o DP. Na 41
// o Recrutamento é o RH da própria equipe; sem a ligação, ele deixa de abrir
// a tela e de ver a equipe. É o mesmo "Também em…" de Configurações › Setores
// e módulos; a prévia diz se a ligação já existe.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { MODULO_DA_EQUIPE } from "../src/lib/pessoas/equipe";

const aplicar = process.argv.includes("--aplicar");
const comRecrutamento = process.argv.includes("--recrutamento");
const empresaEscolhida = process.argv.find((a) => a.startsWith("--empresa="))?.slice("--empresa=".length) ?? null;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });

  const tenants = await prisma.tenant.findMany({ select: { id: true } });
  for (const { id: tenantId } of tenants) {
    const internos = await prisma.person.count({ where: { tenantId, isInternal: true, type: "COLABORADOR" } });
    if (internos === 0) continue;

    const marcadas = (await prisma.company.findMany({ where: { tenantId, isOfficeCompany: true }, select: { id: true } })).map((c) => c.id);
    if (marcadas.length === 0) {
      console.log(`Escritório ${tenantId}: ${internos} na equipe, nenhuma empresa marcada como do escritório. Marque na ficha da empresa e rode de novo.`);
      continue;
    }
    const alvo = marcadas.length === 1 ? marcadas[0]! : empresaEscolhida && marcadas.includes(empresaEscolhida) ? empresaEscolhida : null;
    if (!alvo) {
      console.log(`Escritório ${tenantId}: ${marcadas.length} empresas marcadas como do escritório (${marcadas.join(", ")}). Diga qual com --empresa=<id>.`);
      continue;
    }

    const semEmpresa = await prisma.person.count({ where: { tenantId, isInternal: true, type: "COLABORADOR", currentCompanyId: null } });
    const comOutra = await prisma.person.count({ where: { tenantId, isInternal: true, type: "COLABORADOR", currentCompanyId: { notIn: [...marcadas] } } });
    const setorRecrutamento = await prisma.sector.count({ where: { tenantId, code: "recrutamento" } });
    const jaLigado = await prisma.tenantModuleSector.count({ where: { tenantId, moduleCode: MODULO_DA_EQUIPE, sectorCode: "recrutamento" } });
    console.log(
      `Escritório ${tenantId}: ${internos} na equipe → ${semEmpresa} sem empresa vão para a empresa ${alvo}; ${comOutra} com outra empresa ficam como estão. ` +
        `Recrutamento nos Colaboradores: ${setorRecrutamento === 0 ? "o setor não existe" : jaLigado > 0 ? "já ligado" : comRecrutamento ? "será ligado" : "não ligado (use --recrutamento)"}.`
    );
    if (!aplicar) continue;

    await prisma.person.updateMany({ where: { tenantId, isInternal: true, type: "COLABORADOR", currentCompanyId: null }, data: { currentCompanyId: alvo } });
    if (comRecrutamento && setorRecrutamento > 0 && jaLigado === 0) {
      await prisma.tenantModuleSector.create({ data: { tenantId, moduleCode: MODULO_DA_EQUIPE, sectorCode: "recrutamento" } });
    }
  }

  console.log(aplicar ? "\nGravado." : "\nPrévia: nada foi gravado. Rode com --aplicar para gravar.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
