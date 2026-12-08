// Carga da etapa 3 do DP único (07/12/2026, MIG-1173, docs/DP-UNICO.md):
// o VR e o VA do DP atual viram rubrica fixa do contrato no DP (decisão 3).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/dp-unico-etapa-3.ts --previa
//   npx tsx --env-file=.env scripts/dp-unico-etapa-3.ts --aplicar
//
// Rode DEPOIS do deploy da etapa 3 e ANTES da migration de apagar as tabelas
// (etapa 5): é daqui que sai o que o cálculo precisa dos benefícios.
//
// O que faz, por escritório:
// - para cada vale-refeição e vale-alimentação ATIVO (`benefit_assignments`)
//   de quem tem contrato no DP, uma rubrica fixa com o desconto do empregado
//   (`discountValue`), de `startDate` até `endDate` (o mês, "AAAA-MM");
// - as rubricas "Vale-refeição (desconto)" e "Vale-alimentação (desconto)"
//   (desconto, sem incidência — PAT), criadas no primeiro código livre a
//   partir do 083, se o escritório ainda não as tem pelo nome;
// - o que já foi carregado (mesma pessoa, rubrica e mês de início) não entra
//   de novo: rodar duas vezes não duplica.
//
// Fica de fora, e a prévia lista: quem não tem contrato no DP, o benefício
// sem desconto do empregado e os outros benefícios (plano de saúde, VT…: o DP
// já tem os dele). O valor pago pela empresa (`companyValue`) não vira rubrica
// — a folha não lança custo da empresa —; vai na observação da rubrica fixa.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { RUBRICAS_PADRAO } from "../src/lib/dp2/rubricas";
import { rubricaFixaDaCarga, rubricasDaCarga, tipoDaCarga, type BeneficioDaCarga } from "../src/lib/dp/beneficiosNaFolha";

const previa = process.argv.includes("--previa");
const aplicar = process.argv.includes("--aplicar");
if (previa === aplicar) {
  console.log("Uso: npx tsx --env-file=.env scripts/dp-unico-etapa-3.ts --previa | --aplicar");
  process.exit(0);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  const codigosDoMotor = new Set(RUBRICAS_PADRAO.map((r) => r.codigo));
  const tenants = await prisma.tenant.findMany({ select: { id: true, name: true } });
  let totalCriadas = 0;

  // Lido em SQL: os modelos do DP atual saem do schema na etapa 5, e a carga
  // tem de rodar antes da migration que apaga as tabelas.
  const existe = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
    "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'benefit_assignments'"
  );
  if (Number(existe[0]?.n ?? 0) === 0) {
    console.log("A tabela benefit_assignments não existe mais (a etapa 5 já a apagou): não há o que carregar.");
    await prisma.$disconnect();
    return;
  }

  for (const t of tenants) {
    type Linha = { id: string; personId: string; companyValue: unknown; discountValue: unknown; startDate: Date; endDate: Date | null; nome: string; tipo: string; pessoa: string; contrato: string | null };
    const linhas = await prisma.$queryRawUnsafe<Linha[]>(
      "SELECT ba.id, ba.personId, ba.companyValue, ba.discountValue, ba.startDate, ba.endDate, bc.name nome, bc.type tipo, p.name pessoa, v.id contrato " +
        "FROM benefit_assignments ba JOIN benefit_catalogs bc ON bc.id = ba.benefitId JOIN people p ON p.id = ba.personId LEFT JOIN dp2_vinculos v ON v.personId = ba.personId " +
        "WHERE ba.tenantId = ? AND ba.status = 'ATIVO'",
      t.id
    );
    const vinculos = linhas.map((l) => ({
      ...l,
      benefit: { name: l.nome, type: l.tipo },
      person: { name: l.pessoa, dp2Vinculo: l.contrato ? { id: l.contrato } : null },
    }));
    if (vinculos.length === 0) continue;
    console.log(`\n━━ Escritório ${t.name} (${t.id}) ━━`);

    const daCarga: BeneficioDaCarga[] = [];
    const fora: string[] = [];
    for (const v of vinculos) {
      const tipo = tipoDaCarga(v.benefit.type);
      if (!tipo) {
        fora.push(`${v.person.name}: ${v.benefit.name} (não é VR nem VA)`);
        continue;
      }
      if (!v.person.dp2Vinculo) {
        fora.push(`${v.person.name}: ${v.benefit.name} (sem contrato no DP)`);
        continue;
      }
      const desconto = v.discountValue === null ? 0 : Number(v.discountValue);
      if (desconto <= 0) {
        fora.push(`${v.person.name}: ${v.benefit.name} (sem desconto do empregado)`);
        continue;
      }
      daCarga.push({
        personId: v.personId,
        tipo,
        desconto,
        valorDaEmpresa: v.companyValue === null ? null : Number(v.companyValue),
        inicio: v.startDate,
        fim: v.endDate,
        beneficio: v.benefit.name,
      });
    }

    // As rubricas, pelo nome; a que faltar nasce no primeiro código livre.
    const existentes = await prisma.dp2Rubrica.findMany({ where: { tenantId: t.id }, select: { id: true, codigo: true, nome: true } });
    const ocupados = new Set([...existentes.map((r) => r.codigo), ...codigosDoMotor]);
    const rubricaDe = new Map<string, string>();
    const aCriar: { codigo: string; nome: string }[] = [];
    for (const r of rubricasDaCarga([...new Set(daCarga.map((d) => d.tipo))])) {
      const ja = existentes.find((e) => e.nome === r.nome);
      if (ja) {
        rubricaDe.set(r.tipo, ja.id);
        continue;
      }
      let n = 83;
      while (ocupados.has(String(n).padStart(3, "0"))) n++;
      const codigo = String(n).padStart(3, "0");
      ocupados.add(codigo);
      aCriar.push({ codigo, nome: r.nome });
      if (aplicar) {
        const criada = await prisma.dp2Rubrica.create({
          data: { tenantId: t.id, codigo, nome: r.nome, tipo: "DESCONTO", papel: null, lancamento: "VALOR", incideInss: false, incideFgts: false, incideIrrf: false },
          select: { id: true },
        });
        rubricaDe.set(r.tipo, criada.id);
      }
    }

    let criadas = 0;
    let jaCarregadas = 0;
    for (const d of daCarga) {
      const rubricaId = rubricaDe.get(d.tipo);
      const linha = rubricaFixaDaCarga(d);
      if (rubricaId) {
        const ja = await prisma.dp2RubricaFixa.count({ where: { tenantId: t.id, personId: d.personId, rubricaId, inicio: linha.inicio } });
        if (ja > 0) {
          jaCarregadas++;
          continue;
        }
      }
      criadas++;
      if (aplicar && rubricaId) {
        await prisma.dp2RubricaFixa.create({ data: { tenantId: t.id, personId: d.personId, rubricaId, valor: linha.valor, inicio: linha.inicio, fim: linha.fim, observacao: linha.observacao } });
      }
    }
    totalCriadas += criadas;

    console.log(`  VR/VA ativos: ${vinculos.length}; vão para o contrato: ${daCarga.length}`);
    console.log(`  rubricas a criar: ${aCriar.length ? aCriar.map((r) => `${r.codigo} ${r.nome}`).join(", ") : "nenhuma (já existem)"}`);
    console.log(`  rubricas fixas ${aplicar ? "criadas" : "a criar"}: ${criadas}; já carregadas antes: ${jaCarregadas}`);
    if (fora.length) {
      console.log("  Ficam de fora:");
      for (const f of fora) console.log(`    ${f}`);
    }
  }

  console.log(`\n${aplicar ? "Criadas" : "A criar"}, somando os escritórios: ${totalCriadas} rubrica(s) fixa(s).`);
  if (previa) console.log("Prévia: nada foi gravado.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
