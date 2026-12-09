// A Produção do cliente com dados simulados, no banco LOCAL (08/12/2026,
// FUN-1227). Preenche o espelho da Produção (ordens e estruturas) e o do
// Estoque do cliente (o saldo do "Falta comprar") de uma empresa, sem chamar o
// Omie, para testar a tela /producao no localhost.
//
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/producao-simulada.ts                 (a primeira empresa ativa do 41tech)
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/producao-simulada.ts --empresa <id>  (uma empresa escolhida)
//   node scripts/local/com-banco-local.mjs npx tsx scripts/local/producao-simulada.ts --limpar        (tira o que este script gravou)
//
// O que grava:
// - liga os módulos Produção (`bpo_producao`) e Estoque do cliente (`bpo_estoque_omie`) no tenant;
// - se a empresa não tem conta do Omie, uma conta DE MENTIRA (rótulo "Omie (simulado, local)"),
//   só para a empresa aparecer no seletor das telas do Omie;
// - o espelho do estoque (um local, o cadastro resumido e a posição) e o da produção (ordens
//   em cada etapa, uma atrasada, uma sem estrutura, e três estruturas, uma com perda),
//   com as linhas de leitura em "ok" — a tela abre sem pedir leitura ao Omie.
//
// Ponha `OMIE_SIMULADO=1` no `.env.localdev`: com ele, o "Atualizar do Omie" e o cron
// não saem da máquina (o transporte do Omie recusa; a tela mostra a falha em amarelo).
// Rodar o script de novo volta tudo ao estado simulado.
//
// Idempotente. Dados fictícios. Recusa qualquer banco que não seja de 127.0.0.1/localhost.

import { randomBytes } from "node:crypto";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { encryptSecret } from "../../src/lib/crypto";

const SLUG_DO_TENANT = "41tech";
const ROTULO_DA_CONTA = "Omie (simulado, local)";
const MODULOS = ["bpo_producao", "bpo_estoque_omie"];
const LOCAL = "9000000001";

function argumento(nome: string): string | null {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

/** "AAAA-MM-DD" de hoje em São Paulo, mais `dias`, como data do banco (meia-noite UTC). */
function dia(dias: number): Date {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const d = new Date(`${hoje}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d;
}

// ─── O cenário ──────────────────────────────────────────────────────────────
// Produtos fabricados (P) e matérias-primas (M), com ids no formato do Omie.

const P = {
  banqueta: { id: "9100000001", code: "PA-001", description: "Banqueta de madeira", unit: "UN", family: "Móveis" },
  mesa: { id: "9100000002", code: "PA-002", description: "Mesa de centro", unit: "UN", family: "Móveis" },
  prateleira: { id: "9100000003", code: "PA-003", description: "Prateleira de parede", unit: "UN", family: "Móveis" },
  // Sem estrutura cadastrada: a ordem dele aparece em "sem estrutura".
  cabideiro: { id: "9100000004", code: "PA-004", description: "Cabideiro de pé", unit: "UN", family: "Móveis" },
};
const M = {
  tabua: { id: "9200000001", code: "MP-010", description: "Tábua de pinus 2 m", unit: "UN", saldo: 40 },
  parafuso: { id: "9200000002", code: "MP-011", description: "Parafuso 4x40", unit: "UN", saldo: 2000 },
  verniz: { id: "9200000003", code: "MP-012", description: "Verniz incolor", unit: "L", saldo: -1.5 },
  vidro: { id: "9200000004", code: "MP-013", description: "Tampo de vidro 60 cm", unit: "UN", saldo: 3 },
  // Fora do estoque lido: não tem posição.
  suporte: { id: "9200000005", code: "MP-014", description: "Suporte metálico", unit: "UN", saldo: null as number | null },
};

const ESTRUTURAS = [
  {
    produto: P.banqueta,
    itens: [
      { item: "1", m: M.tabua, quantidade: 2, perda: 10 },
      { item: "2", m: M.parafuso, quantidade: 8, perda: 0 },
      { item: "3", m: M.verniz, quantidade: 0.25, perda: 5 },
    ],
  },
  {
    produto: P.mesa,
    itens: [
      { item: "1", m: M.tabua, quantidade: 3, perda: 0 },
      { item: "2", m: M.vidro, quantidade: 1, perda: 0 },
      { item: "3", m: M.parafuso, quantidade: 12, perda: 0 },
    ],
  },
  {
    produto: P.prateleira,
    itens: [
      { item: "1", m: M.tabua, quantidade: 1, perda: 0 },
      { item: "2", m: M.suporte, quantidade: 2, perda: 0 },
    ],
  },
];

// Etapa do Omie: 10 aberta, 20–40 em produção, 60 concluída (a leitura da tela; ver producao.ts).
const ORDENS = [
  { id: "9300000001", numero: "2026/00101", produto: P.banqueta, qtd: 20, etapa: "10", previsao: 7 },
  { id: "9300000002", numero: "2026/00102", produto: P.banqueta, qtd: 10, etapa: "20", previsao: 2, inicio: -2 },
  // Atrasada: previsão de três dias atrás, ainda em aberto.
  { id: "9300000003", numero: "2026/00103", produto: P.mesa, qtd: 5, etapa: "10", previsao: -3 },
  { id: "9300000004", numero: "2026/00104", produto: P.prateleira, qtd: 15, etapa: "30", previsao: 10, inicio: -1 },
  { id: "9300000005", numero: "2026/00105", produto: P.cabideiro, qtd: 4, etapa: "10", previsao: 12 },
  { id: "9300000006", numero: "2026/00095", produto: P.banqueta, qtd: 30, etapa: "60", previsao: -10, inicio: -15, concluida: -9 },
  { id: "9300000007", numero: "2026/00096", produto: P.mesa, qtd: 8, etapa: "60", previsao: -20, inicio: -25, concluida: -21 },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const host = new URL(url.replace(/^mysql:/, "http:")).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error("Recusado: só no banco local (a DATABASE_URL não é de 127.0.0.1/localhost).");
  const p = new PrismaClient({ adapter: new PrismaMariaDb(url) });

  const tenant = await p.tenant.findFirst({ where: { slug: SLUG_DO_TENANT }, select: { id: true } });
  if (!tenant) throw new Error(`tenant ${SLUG_DO_TENANT} não encontrado`);
  const tenantId = tenant.id;

  const pedida = argumento("--empresa");
  const empresa = pedida
    ? await p.company.findFirst({ where: { id: pedida, tenantId }, select: { id: true, name: true } })
    : await p.company.findFirst({ where: { tenantId, status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (!empresa) throw new Error(pedida ? `Empresa ${pedida} não encontrada no ${SLUG_DO_TENANT}.` : "Nenhuma empresa ativa no tenant.");
  const companyId = empresa.id;
  const instanceKey = `empresa:${companyId}`;
  const daEmpresa = { tenantId, companyId };

  const apagarEspelhos = async () => {
    await p.omieProductionOrder.deleteMany({ where: daEmpresa });
    await p.omieProductStructureItem.deleteMany({ where: daEmpresa });
    await p.omieProductionRead.deleteMany({ where: daEmpresa });
    await p.omieStockPosition.deleteMany({ where: daEmpresa });
    await p.omieStockProduct.deleteMany({ where: daEmpresa });
    await p.omieStockLocation.deleteMany({ where: daEmpresa });
    await p.omieStockRead.deleteMany({ where: daEmpresa });
  };

  if (process.argv.includes("--limpar")) {
    await apagarEspelhos();
    const conta = await p.tenantIntegration.deleteMany({ where: { tenantId, integrationCode: "omie", instanceKey, label: ROTULO_DA_CONTA } });
    console.log(`Limpo: os espelhos de ${empresa.name} e ${conta.count} conta simulada do Omie. Os módulos continuam ligados.`);
    await p.$disconnect();
    return;
  }

  for (const moduleCode of MODULOS) {
    await p.tenantModule.upsert({ where: { tenantId_moduleCode: { tenantId, moduleCode } }, update: { enabled: true }, create: { tenantId, moduleCode, enabled: true } });
  }

  // A conta de mentira, só se a empresa não tem uma: a chave não abre conta nenhuma no Omie.
  const conta = await p.tenantIntegration.findUnique({ where: { tenantId_integrationCode_instanceKey: { tenantId, integrationCode: "omie", instanceKey } }, select: { id: true } });
  if (!conta) {
    const config = { appKey: "simulado-local", appSecret: randomBytes(16).toString("hex") };
    await p.tenantIntegration.create({ data: { tenantId, integrationCode: "omie", instanceKey, label: ROTULO_DA_CONTA, enabled: true, configEnc: encryptSecret(JSON.stringify(config)) } });
  }

  await apagarEspelhos();
  const agora = new Date();
  const lidaEm = new Date(agora.getTime() - 2 * 60 * 60_000);
  const terminouEm = new Date(lidaEm.getTime() + 75_000);

  // ── O estoque: um local, o cadastro resumido e a posição ──────────────────
  await p.omieStockLocation.create({ data: { ...daEmpresa, omieLocationId: LOCAL, code: "DEP", description: "Depósito (simulado)", kind: "Próprio", isDefault: true, inactive: false, fetchedAt: lidaEm } });
  const cadastro = [...Object.values(P).map((x) => ({ ...x, saldo: 0 as number | null })), ...Object.values(M)];
  await p.omieStockProduct.createMany({
    data: cadastro.map((x) => ({ ...daEmpresa, omieProductId: x.id, code: x.code, description: x.description, unit: x.unit, family: "family" in x ? (x as { family: string }).family : "Matéria-prima", ncm: null, inactive: false, fetchedAt: lidaEm })),
  });
  await p.omieStockPosition.createMany({
    data: cadastro
      .filter((x) => x.saldo !== null)
      .map((x) => ({ ...daEmpresa, omieLocationId: LOCAL, omieProductId: x.id, code: x.code, description: x.description, balance: x.saldo, reserved: 0, physical: x.saldo, minimum: null, pending: 0, averageCost: 10, positionDate: dia(0), fetchedAt: lidaEm })),
  });
  await p.omieStockRead.create({
    data: { ...daEmpresa, status: "ok", trigger: "madrugada", startedAt: lidaEm, finishedAt: terminouEm, lastSuccessAt: lidaEm, positionDate: dia(0), productCount: cadastro.length, locationCount: 1, productsFetchedAt: lidaEm },
  });

  // ── A produção: as ordens e as estruturas ─────────────────────────────────
  await p.omieProductionOrder.createMany({
    data: ORDENS.map((o) => ({
      ...daEmpresa,
      omieOrderId: o.id,
      number: o.numero,
      omieProductId: o.produto.id,
      quantity: o.qtd,
      stage: o.etapa,
      concluded: o.etapa === "60",
      forecastDate: dia(o.previsao),
      startDate: "inicio" in o && o.inicio !== undefined ? dia(o.inicio) : null,
      concludedDate: "concluida" in o && o.concluida !== undefined ? dia(o.concluida) : null,
      includedDate: dia(-30),
      omieLocationId: LOCAL,
      reserved: false,
      notes: null,
      fetchedAt: lidaEm,
    })),
  });
  await p.omieProductStructureItem.createMany({
    data: ESTRUTURAS.flatMap((e) =>
      e.itens.map((i) => ({
        ...daEmpresa,
        omieProductId: e.produto.id,
        productCode: e.produto.code,
        productDescription: e.produto.description,
        productUnit: e.produto.unit,
        productFamily: e.produto.family,
        omieItemId: `${e.produto.id}-${i.item}`,
        omieComponentId: i.m.id,
        componentCode: i.m.code,
        componentDescription: i.m.description,
        componentUnit: i.m.unit,
        quantity: i.quantidade,
        lossPercent: i.perda,
        fetchedAt: lidaEm,
      }))
    ),
  });
  await p.omieProductionRead.create({
    data: { ...daEmpresa, status: "ok", trigger: "madrugada", startedAt: lidaEm, finishedAt: terminouEm, lastSuccessAt: lidaEm, orderCount: ORDENS.length, structureCount: ESTRUTURAS.length },
  });

  console.log(`Produção simulada em ${empresa.name} (${companyId}).`);
  console.log(`  ${ORDENS.length} ordens (3 abertas, 2 em produção, 2 concluídas; 1 atrasada; 1 sem estrutura), ${ESTRUTURAS.length} estruturas.`);
  console.log(`  Abra http://localhost:3100/producao?empresa=${companyId}`);
  if (process.env.OMIE_SIMULADO !== "1") console.log("  Atenção: sem OMIE_SIMULADO=1 no .env.localdev, o \"Atualizar do Omie\" tentaria chamar o Omie com a chave de mentira.");
  await p.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
