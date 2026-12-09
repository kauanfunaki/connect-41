// Notas emitidas com o Omie simulado, no banco LOCAL (09/12/2026, MEL-1293).
// Grava três notas de saída fictícias numa empresa do 41tech, no mês corrente,
// para testar o "Baixar PDF" e o "Baixar XML" da tela /notas-emitidas sem o
// Omie de verdade:
//
// - uma NF-e lida do Omie (`origin` OMIE, com `omieIdNF`): o PDF e o XML vêm do
//   Omie simulado (`produtos/dfedocs/ObterNfe.json`);
// - uma NFS-e sem arquivo nenhum: as duas opções aparecem desabilitadas, com o motivo;
// - uma NF-e cancelada lida do Omie: baixa como a primeira.
//
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/notas-emitidas-simuladas.ts                 (a primeira empresa ativa com CNPJ)
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/notas-emitidas-simuladas.ts --empresa <id>
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/notas-emitidas-simuladas.ts --limpar
//
// Liga o módulo Notas emitidas (`bpo_notas_emitidas`) e, se a empresa não tem conta do
// Omie, cria uma DE MENTIRA (a chave não abre conta nenhuma). Ponha
// `OMIE_SIMULADO="scripts/omie-simulado"` no `.env.localdev` e rode o `next dev` com o
// banco local: as chamadas ao Omie respondem dos arquivos da pasta.
//
// Idempotente. Dados fictícios. Recusa qualquer banco que não seja de 127.0.0.1/localhost.

import { randomBytes } from "node:crypto";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { encryptSecret } from "../../src/lib/crypto";

const SLUG_DO_TENANT = "41tech";
const ROTULO_DA_CONTA = "Omie (simulado, local)";
const MODULO = "bpo_notas_emitidas";
/** O começo do `dedupKey` das notas deste script — é por ele que o `--limpar` as acha. */
const MARCA = "SIMULADO-MEL1293:";

function argumento(nome: string): string | null {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

/** Uma chave de acesso fictícia de 44 dígitos com o CNPJ da empresa no lugar do emitente. */
function chaveFicticia(cnpj: string, aamm: string, numero: number): string {
  return `35${aamm}${cnpj}55001${String(numero).padStart(9, "0")}1${String(numero).padStart(8, "0")}`.slice(0, 43) + "0";
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const host = new URL(url.replace(/^mysql:/, "http:")).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error("Recusado: só no banco local (a DATABASE_URL não é de 127.0.0.1/localhost).");
  const p = new PrismaClient({ adapter: new PrismaMariaDb(url) });

  const tenant = await p.tenant.findFirst({ where: { slug: SLUG_DO_TENANT }, select: { id: true } });
  if (!tenant) throw new Error(`tenant ${SLUG_DO_TENANT} não encontrado`);
  const tenantId = tenant.id;

  if (process.argv.includes("--limpar")) {
    const r = await p.fiscalDocument.deleteMany({ where: { tenantId, dedupKey: { startsWith: MARCA } } });
    console.log(`Limpo: ${r.count} nota(s) simulada(s). O módulo e a conta do Omie ficam.`);
    await p.$disconnect();
    return;
  }

  const pedida = argumento("--empresa");
  const empresa = pedida
    ? await p.company.findFirst({ where: { id: pedida, tenantId }, select: { id: true, name: true, cnpj: true } })
    : await p.company.findFirst({ where: { tenantId, status: "ACTIVE", cnpj: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true, cnpj: true } });
  if (!empresa) throw new Error(pedida ? `Empresa ${pedida} não encontrada no ${SLUG_DO_TENANT}.` : "Nenhuma empresa ativa com CNPJ no tenant.");
  const cnpj = (empresa.cnpj ?? "").replace(/\D/g, "");
  if (cnpj.length !== 14) throw new Error(`A empresa ${empresa.name} não tem CNPJ de 14 dígitos: as notas emitidas são achadas pelo CNPJ do emitente.`);
  const companyId = empresa.id;
  const instanceKey = `empresa:${companyId}`;

  await p.tenantModule.upsert({ where: { tenantId_moduleCode: { tenantId, moduleCode: MODULO } }, update: { enabled: true }, create: { tenantId, moduleCode: MODULO, enabled: true } });

  const conta = await p.tenantIntegration.findUnique({ where: { tenantId_integrationCode_instanceKey: { tenantId, integrationCode: "omie", instanceKey } }, select: { id: true } });
  if (!conta) {
    const config = { appKey: "simulado-local", appSecret: randomBytes(16).toString("hex") };
    await p.tenantIntegration.create({ data: { tenantId, integrationCode: "omie", instanceKey, label: ROTULO_DA_CONTA, enabled: true, configEnc: encryptSecret(JSON.stringify(config)) } });
  }

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const competencia = hoje.slice(0, 7);
  const aamm = `${hoje.slice(2, 4)}${hoje.slice(5, 7)}`;
  const emitidaEm = new Date(`${competencia}-01T12:00:00-03:00`);
  const notas = [
    { numero: 9001, tipo: "NFE" as const, situacao: "AUTORIZADA" as const, omieIdNF: "9300000001", valor: 1500, destinatario: "CLIENTE EXEMPLO GAMA LTDA" },
    { numero: 9002, tipo: "NFSE" as const, situacao: "AUTORIZADA" as const, omieIdNF: null, valor: 800, destinatario: "CLIENTE EXEMPLO EPSILON" },
    { numero: 9003, tipo: "NFE" as const, situacao: "CANCELADA" as const, omieIdNF: "9300000003", valor: 320, destinatario: "CLIENTE EXEMPLO GAMA LTDA" },
  ];
  for (const n of notas) {
    const chave = n.tipo === "NFE" ? chaveFicticia(cnpj, aamm, n.numero) : null;
    const dedupKey = `${MARCA}${n.tipo}:${cnpj}:${n.numero}`;
    const dados = {
      tenantId,
      companyId,
      type: n.tipo,
      accessKey: chave,
      number: String(n.numero),
      series: "1",
      issuerName: empresa.name.slice(0, 180),
      issuerDocument: cnpj,
      recipientName: n.destinatario,
      recipientDocument: null,
      amount: n.valor,
      issuedAt: emitidaEm,
      competence: competencia,
      origin: "OMIE" as const,
      situation: n.situacao,
      destination: "IGNORADO" as const,
      ignoredReason: "Nota de teste do Omie simulado (local).",
      renderizavel: false,
      omieIdNF: n.omieIdNF,
    };
    await p.fiscalDocument.upsert({ where: { tenantId_dedupKey: { tenantId, dedupKey } }, update: dados, create: { ...dados, dedupKey } });
  }
  console.log(`Pronto: 3 notas de ${competencia} na ${empresa.name} (${companyId}). Abra /notas-emitidas?empresa=${companyId}&mes=${competencia}.`);
  await p.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
