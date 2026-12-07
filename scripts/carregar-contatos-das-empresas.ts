// Carrega nos Contatos (Geral › Cadastros › Contatos, MEL-1141) os contatos
// que já existem espalhados pelo Connect:
//   - os contatos do contrato dos Honorários (administrativo e financeiro);
//   - o responsável legal da ficha da empresa (nome, e-mail e cargo — sem CPF
//     nem RG: Contatos é cadastro que todo usuário vê).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/carregar-contatos-das-empresas.ts            # prévia, não grava
//   npx tsx --env-file=.env scripts/carregar-contatos-das-empresas.ts --aplicar
//
// Antes: a migration 20261207130000_contatos_e_empresa_do_escritorio aplicada
// (`npx prisma migrate deploy`, nunca `db push`). Pode rodar de novo: o que já
// está nos Contatos não se repete (a regra é src/lib/contatos/carga.ts). A
// prévia mostra só números por escritório, nenhum nome.
//
// Fica de fora, de propósito: o login do portal (é acesso, não contato), o
// contato do WhatsApp (pode ser qualquer pessoa) e os sócios (o quadro
// societário tem tela própria). Quem quiser, cadastra à mão.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { papelDoHonorario, planejarCarga, type ContatoDeOrigem } from "../src/lib/contatos/carga";

const aplicar = process.argv.includes("--aplicar");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });

  const tenants = await prisma.tenant.findMany({ select: { id: true } });
  let totalNovos = 0;
  let totalLigacoes = 0;

  for (const { id: tenantId } of tenants) {
    const [honorarios, responsaveis, existentes] = await Promise.all([
      prisma.honorarioContato.findMany({ where: { tenantId }, select: { companyId: true, papel: true, nome: true, telefone: true, email: true } }),
      prisma.company.findMany({
        where: { tenantId, responsavelLegalNome: { not: null } },
        select: { id: true, responsavelLegalNome: true, responsavelLegalEmail: true, responsavelLegalCargo: true },
      }),
      prisma.contact.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, companies: { select: { companyId: true, roles: true } } } }),
    ]);

    const origem: ContatoDeOrigem[] = [];
    for (const h of honorarios) {
      const papel = papelDoHonorario(h.papel);
      if (papel) origem.push({ companyId: h.companyId, nome: h.nome, email: h.email, telefone: h.telefone, cargo: null, papel });
    }
    for (const c of responsaveis) {
      origem.push({ companyId: c.id, nome: c.responsavelLegalNome ?? "", email: c.responsavelLegalEmail, telefone: null, cargo: c.responsavelLegalCargo, papel: "responsavel_legal" });
    }
    if (origem.length === 0) continue;

    const plano = planejarCarga(
      origem,
      existentes.map((c) => ({ id: c.id, nome: c.name, email: c.email, empresas: c.companies }))
    );
    const vinculosNovos = plano.novos.reduce((n, c) => n + c.vinculos.length, 0);
    console.log(
      `Escritório ${tenantId}: ${origem.length} na origem (${honorarios.length} dos Honorários, ${responsaveis.length} responsáveis legais) → ` +
        `${plano.novos.length} contatos novos com ${vinculosNovos} empresas, ${plano.ligacoes.length} ligações em contatos que já existem, ${plano.iguais} iguais`
    );
    totalNovos += plano.novos.length;
    totalLigacoes += plano.ligacoes.length;
    if (!aplicar) continue;

    await prisma.$transaction(async (tx) => {
      for (const c of plano.novos) {
        await tx.contact.create({
          data: {
            tenantId,
            name: c.nome.slice(0, 180),
            email: c.email?.slice(0, 120) ?? null,
            phone: c.telefone?.slice(0, 30) ?? null,
            companies: { create: c.vinculos.map((v) => ({ tenantId, companyId: v.companyId, roles: v.roles, jobTitle: v.jobTitle?.slice(0, 80) ?? null })) },
          },
        });
      }
      for (const l of plano.ligacoes) {
        await tx.contactCompany.upsert({
          where: { contactId_companyId: { contactId: l.contactId, companyId: l.companyId } },
          create: { tenantId, contactId: l.contactId, companyId: l.companyId, roles: l.roles, jobTitle: l.jobTitle?.slice(0, 80) ?? null },
          update: { roles: l.roles },
        });
      }
    }, { timeout: 120_000 });
  }

  console.log(`\nTotal: ${totalNovos} contatos novos, ${totalLigacoes} ligações em contatos que já existem.`);
  console.log(aplicar ? "Gravado." : "Prévia: nada foi gravado. Rode com --aplicar para gravar.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
