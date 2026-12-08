// Etapa 4 do DP único (07/12/2026, MIG-1173, docs/DP-UNICO.md): a empresa do
// escritório na folha (decisão 6). Por padrão o DP calcula a folha da própria
// equipe: a empresa do escritório (`Company.isOfficeCompany`) entra no DP como
// as clientes, e a equipe interna (`Person.isInternal`) é o quadro dela.
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/dp-unico-etapa-4.ts --previa
//   npx tsx --env-file=.env scripts/dp-unico-etapa-4.ts --aplicar
//
// O que faz, por escritório:
// - sem empresa marcada como do escritório: cria uma, com o nome e o CNPJ do
//   escritório (`tenants`), marcada (o escritório novo já nasce com ela,
//   `criarWorkspace`);
// - com uma empresa do escritório só: põe nela a equipe interna sem empresa
//   (como o scripts/equipe-na-empresa-do-escritorio.ts do MEL-1141).
// Quem da equipe está em outra empresa fica como está (a prévia conta). Com
// mais de uma empresa marcada, nada é escolhido: a prévia avisa.
//
// O contrato do DP de cada um da equipe (salário, dependentes…) é cadastrado
// em DP › Colaboradores, na empresa do escritório: a carga não inventa salário.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { formatCnpj } from "../src/lib/format";
import { proximoNumero } from "../src/lib/enderecoCurtoNumeracao";

const previa = process.argv.includes("--previa");
const aplicar = process.argv.includes("--aplicar");
if (previa === aplicar) {
  console.log("Uso: npx tsx --env-file=.env scripts/dp-unico-etapa-4.ts --previa | --aplicar");
  process.exit(0);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  const tenants = await prisma.tenant.findMany({ select: { id: true, name: true, cnpj: true } });
  let aFazer = 0;

  for (const t of tenants) {
    const marcadas = await prisma.company.findMany({ where: { tenantId: t.id, isOfficeCompany: true }, select: { id: true, name: true } });
    const internos = await prisma.person.count({ where: { tenantId: t.id, isInternal: true, type: "COLABORADOR" } });
    console.log(`\n━━ Escritório ${t.name} (${t.id}) ━━`);
    console.log(`  Empresas do escritório: ${marcadas.length ? marcadas.map((m) => m.name).join(", ") : "nenhuma"}; equipe interna: ${internos}`);

    let alvo: string | null = marcadas.length === 1 ? marcadas[0]!.id : null;
    if (marcadas.length === 0) {
      aFazer++;
      console.log(`  ${aplicar ? "Criada" : "Criar"} a empresa do escritório "${t.name}"${t.cnpj ? ` (${t.cnpj})` : ""}.`);
      if (aplicar) {
        alvo = await prisma.$transaction(async (tx) => {
          const criada = await tx.company.create({
            data: { tenantId: t.id, number: await proximoNumero(tx, "empresa", t.id), name: t.name.slice(0, 180), cnpj: t.cnpj ? formatCnpj(t.cnpj) : null, isOfficeCompany: true },
            select: { id: true },
          });
          return criada.id;
        });
      }
    } else if (marcadas.length > 1) {
      console.log("  ! Mais de uma empresa marcada como do escritório: a equipe sem empresa fica como está (use scripts/equipe-na-empresa-do-escritorio.ts --empresa=<id>).");
    }

    const semEmpresa = await prisma.person.count({ where: { tenantId: t.id, isInternal: true, type: "COLABORADOR", currentCompanyId: null } });
    const emOutra = marcadas.length
      ? await prisma.person.count({ where: { tenantId: t.id, isInternal: true, type: "COLABORADOR", currentCompanyId: { notIn: marcadas.map((m) => m.id) } } })
      : 0;
    if (semEmpresa > 0) {
      if (alvo || marcadas.length === 0) aFazer += semEmpresa;
      console.log(`  Equipe sem empresa ${aplicar && alvo ? "posta" : "a pôr"} na empresa do escritório: ${semEmpresa}`);
      if (aplicar && alvo) {
        await prisma.person.updateMany({ where: { tenantId: t.id, isInternal: true, type: "COLABORADOR", currentCompanyId: null }, data: { currentCompanyId: alvo } });
      }
    }
    if (emOutra > 0) console.log(`  ! Equipe com outra empresa na ficha (fica como está): ${emOutra}`);
    if (alvo) {
      const comContrato = await prisma.dp2Vinculo.count({ where: { tenantId: t.id, companyId: alvo } });
      console.log(`  Contratos no DP na empresa do escritório: ${comContrato} (cadastre os que faltam em DP › Colaboradores).`);
    }
  }

  console.log(`\n${aplicar ? "Feito" : "A fazer"}, somando os escritórios: ${aFazer}.`);
  if (previa) console.log("Prévia: nada foi gravado.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
