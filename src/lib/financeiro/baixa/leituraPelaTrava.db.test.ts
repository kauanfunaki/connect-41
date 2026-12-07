import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { proximoNumero } from "@/lib/enderecoCurtoNumeracao";

// A leitura depois do FOR UPDATE (BUG-1154, 07/12/2026), com duas transações de verdade num MySQL
// descartável: uma segura a trava e grava; a outra já leu alguma coisa (a foto do REPEATABLE READ está
// tirada), espera a trava e tem de enxergar o que a primeira gravou. Com o `findFirst` depois do
// `FOR UPDATE`, todos estes casos falham. Roda só com o banco de verificação local:
//   CONNECT41_TRAVA_TEST_DATABASE_URL=mysql://root:…@127.0.0.1:3307/connect41_verif_… npx vitest run src/lib/financeiro/baixa/leituraPelaTrava.db.test.ts
vi.mock("server-only", () => ({}));

const url = process.env.CONNECT41_TRAVA_TEST_DATABASE_URL;
const habilitado = !!url;
if (url) {
  const u = new URL(url);
  if (u.hostname !== "127.0.0.1" || !u.pathname.startsWith("/connect41_verif")) throw new Error("Este teste exige um banco de verificação local (127.0.0.1, connect41_verif…).");
  process.env.DATABASE_URL = url;
}
const { getPrisma } = await import("@/lib/prisma");
const { espelharBaixaDoOmie } = await import("./servidor");
const { salvarDistribuicao, obterDistribuicao } = await import("@/lib/contabil-core/servidor/faturas");
const { associarPagamento } = await import("@/lib/contabil-core/servidor/cartoes");
const { validarTokenCompartilhado } = await import("@/lib/ops/servidor");

const SLUG = "leitura-pela-trava-qa";
const d = { tenantId: "", companyId: "", empresaId: "", agenciaId: "", contaId: "", cartaoId: "", counterpartyId: "" };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * `segura` trava e grava numa transação; `espera` começa a sua, lê alguma coisa (fixando a foto), avisa e
 * depois chama o código que trava a mesma linha. A primeira só confirma depois que a segunda já está
 * parada na trava.
 */
async function corrida<T>(segura: (tx: Parameters<Parameters<ReturnType<typeof getPrisma>["$transaction"]>[0]>[0]) => Promise<void>, espera: () => Promise<T>): Promise<T> {
  let travou!: () => void;
  const travada = new Promise<void>((r) => (travou = r));
  const primeira = getPrisma().$transaction(async (tx) => {
    await segura(tx);
    travou();
    await esperar(800);
  }, { timeout: 20_000 });
  await travada;
  const [, valor] = await Promise.all([primeira, espera()]);
  return valor;
}

describe.skipIf(!habilitado)("leitura pela trava, com duas transações num MySQL de verificação", () => {
  beforeAll(async () => {
    const db = getPrisma();
    const tenant = await db.tenant.upsert({ where: { slug: SLUG }, create: { name: "Trava QA", slug: SLUG }, update: {} });
    const company =
      (await db.company.findFirst({ where: { tenantId: tenant.id, cnpj: "11222333000181" } })) ??
      (await db.company.create({ data: { tenantId: tenant.id, number: await proximoNumero(db, "empresa", tenant.id), cnpj: "11222333000181", name: "EMPRESA FICTÍCIA DA TRAVA" } }));
    const cp = await db.financeCounterparty.create({ data: { tenantId: tenant.id, companyId: company.id, name: "Fornecedor fictício" } });
    const empresa =
      (await db.coreEmpresa.findFirst({ where: { companyId: company.id } })) ??
      (await db.coreEmpresa.create({ data: { tenantId: tenant.id, companyId: company.id, cnpj: "11.222.333/0001-81", razaoSocial: "EMPRESA FICTÍCIA DA TRAVA", regimeTributario: "simples" } }));
    const agencia = await db.coreAgencia.create({ data: { tenantId: tenant.id, empresaId: empresa.id, bancoSigla: "TST", agencia: "0001", numero: String(Date.now()).slice(-8), chave: "a".repeat(64) } });
    const conta = await db.corePlanoConta.create({ data: { tenantId: tenant.id, empresaId: empresa.id, codigo: `9.${Date.now()}`, descricao: "Despesa fictícia", tipo: "despesa", tipoSa: "A" } });
    const cartao = await db.coreCartaoCredito.create({ data: { tenantId: tenant.id, empresaId: empresa.id, nome: "Cartão fictício", bandeira: "visa", diaFechamento: 1, diaVencimento: 10 } });
    Object.assign(d, { tenantId: tenant.id, companyId: company.id, empresaId: empresa.id, agenciaId: agencia.id, contaId: conta.id, cartaoId: cartao.id, counterpartyId: cp.id });
  }, 60_000);

  afterAll(async () => {
    if (!habilitado) return;
    const db = getPrisma();
    const w = { tenantId: d.tenantId };
    await db.opsApiCredential.deleteMany({ where: w });
    await db.coreFaturaDistribuicao.deleteMany({ where: w });
    await db.coreFaturaCartao.deleteMany({ where: w });
    await db.coreRegistro.deleteMany({ where: w });
    await db.coreTransacao.deleteMany({ where: w });
    await db.coreCartaoCredito.deleteMany({ where: w });
    await db.corePlanoConta.deleteMany({ where: w });
    await db.coreAgencia.deleteMany({ where: w });
    await db.financeEntryPayment.deleteMany({ where: w });
    await db.financeEntry.deleteMany({ where: w });
    await db.financeCounterparty.deleteMany({ where: w });
    await db.$disconnect();
  }, 60_000);

  async function transacao(valor: string) {
    return getPrisma().coreTransacao.create({
      data: { tenantId: d.tenantId, empresaId: d.empresaId, agenciaId: d.agenciaId, data: new Date("2026-12-05T00:00:00Z"), valor, historico: "PAGTO FATURA FICTICIA", dc: "D", status: "processada", hashDedup: Math.random().toString(16).slice(2).padEnd(64, "0").slice(0, 64) },
    });
  }

  async function fatura(competencia: string, transacaoId: string | null) {
    return getPrisma().coreFaturaCartao.create({ data: { tenantId: d.tenantId, empresaId: d.empresaId, cartaoId: d.cartaoId, competencia, status: transacaoId ? "paga" : "fechada", transacaoId } });
  }

  it("a baixa confirmada enquanto a sincronização do Omie esperava entra no plano do espelho", async () => {
    const db = getPrisma();
    const conta = await db.financeEntry.create({
      data: { tenantId: d.tenantId, companyId: d.companyId, kind: "PAGAR", counterpartyId: d.counterpartyId, competence: "2026-12", dueDate: new Date("2026-12-10T12:00:00Z"), amount: "100.00", omieTitleId: "900001" },
    });
    const pagoEm = new Date("2026-12-05T12:00:00Z");
    await corrida(
      async (tx) => {
        // O usuário paga no Connect: trava a conta e grava a baixa.
        await tx.$queryRaw`SELECT id FROM finance_entries WHERE id = ${conta.id} FOR UPDATE`;
        await tx.financeEntryPayment.create({ data: { tenantId: d.tenantId, companyId: d.companyId, entryId: conta.id, paidAt: pagoEm, principal: "100.00", cash: "100.00", origin: "MANUAL" } });
      },
      () =>
        db.$transaction(async (tx) => {
          // A sincronização já leu a conta (como `espelharEFechar`) antes de travar.
          await tx.financeEntry.findUniqueOrThrow({ where: { id: conta.id }, select: { tenantId: true } });
          await espelharBaixaDoOmie(tx, { id: conta.id, tenantId: d.tenantId, companyId: d.companyId }, { pagoCentavos: 10_000, paidAtMs: pagoEm.getTime() });
        }, { timeout: 20_000 })
    );
    const baixas = await db.financeEntryPayment.findMany({ where: { entryId: conta.id }, select: { origin: true, principal: true } });
    // Sem a leitura pela trava, o espelho não via a baixa daqui e criava uma OMIE de 100: pago em dobro.
    expect(baixas.map((b) => b.origin)).toEqual(["MANUAL"]);
  }, 30_000);

  it("a baixa do Omie apagada enquanto a sincronização esperava não é atualizada nem duplicada", async () => {
    const db = getPrisma();
    const conta = await db.financeEntry.create({
      data: { tenantId: d.tenantId, companyId: d.companyId, kind: "PAGAR", counterpartyId: d.counterpartyId, competence: "2026-12", dueDate: new Date("2026-12-10T12:00:00Z"), amount: "100.00", omieTitleId: "900002" },
    });
    const antiga = await db.financeEntryPayment.create({ data: { tenantId: d.tenantId, companyId: d.companyId, entryId: conta.id, paidAt: new Date("2026-12-01T12:00:00Z"), principal: "40.00", cash: "40.00", origin: "OMIE" } });
    await corrida(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM finance_entries WHERE id = ${conta.id} FOR UPDATE`;
        await tx.financeEntryPayment.delete({ where: { id: antiga.id } });
      },
      () =>
        db.$transaction(async (tx) => {
          await tx.financeEntry.findUniqueOrThrow({ where: { id: conta.id }, select: { tenantId: true } });
          await espelharBaixaDoOmie(tx, { id: conta.id, tenantId: d.tenantId, companyId: d.companyId }, { pagoCentavos: 10_000, paidAtMs: new Date("2026-12-05T12:00:00Z").getTime() });
        }, { timeout: 20_000 })
    );
    const baixas = await db.financeEntryPayment.findMany({ where: { entryId: conta.id }, select: { origin: true, principal: true } });
    // Com a foto velha, o plano atualizava a baixa apagada (o update não acha a linha e a sincronização cai).
    expect(baixas.map((b) => [b.origin, b.principal.toString()])).toEqual([["OMIE", "100"]]);
  }, 30_000);

  it("a recomposição pelo NEO enquanto a fatura esperava entra na classificação que a distribuição vê", async () => {
    const t = await transacao("250.00");
    const f = await fatura("2026-10", t.id);
    const c = { tenantId: d.tenantId, empresaId: d.empresaId, cartaoId: d.cartaoId, faturaId: f.id, userId: null };
    const r = await corrida(
      async (tx) => {
        // O NEO trava o pagamento e grava uma partida nova.
        await tx.$queryRaw`SELECT id FROM core_transacoes WHERE id = ${t.id} FOR UPDATE`;
        await tx.coreRegistro.create({
          data: { tenantId: d.tenantId, empresaId: d.empresaId, transacaoId: t.id, lancamentoId: "00000000-0000-4000-8000-000000000001", contaId: d.contaId, agenciaId: d.agenciaId, descricao: "Recomposição fictícia", historico: "Recomposição fictícia", historicoExtrato: "PAGTO FATURA FICTICIA", dc: "D", tipoRegra: "manual", valor: "250.00", dataLancamento: new Date("2026-12-05T00:00:00Z") },
        });
      },
      () => salvarDistribuicao(c, { versao: 0, distribuicoes: {} })
    );
    expect(r.ok).toBe(true);
    const depois = await obterDistribuicao(c);
    // Sem travar o pagamento antes da foto, a escrita calculava a classificação sem a partida do NEO.
    expect(r.ok && depois.ok && r.valor.valor.classificacaoHash).toBe(depois.ok && depois.valor.classificacaoHash);
  }, 30_000);

  it("a transação desfeita enquanto a associação esperava não quita a fatura", async () => {
    const db = getPrisma();
    const t = await transacao("0.00");
    const f = await fatura("2026-11", null);
    const r = await corrida(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM core_transacoes WHERE id = ${t.id} FOR UPDATE`;
        await tx.coreTransacao.update({ where: { id: t.id }, data: { deletedAt: new Date() } });
      },
      () => associarPagamento(d.tenantId, d.empresaId, d.cartaoId, f.id, t.id)
    );
    expect(r.ok).toBe(false);
    expect((await db.coreFaturaCartao.findUniqueOrThrow({ where: { id: f.id } })).transacaoId).toBeNull();
  }, 30_000);

  it("a chave do Orquestrador revogada enquanto a validação esperava não passa", async () => {
    const db = getPrisma();
    const tokenHash = "b".repeat(64);
    await db.opsApiCredential.upsert({ where: { tenantId: d.tenantId }, create: { tenantId: d.tenantId, tokenHash }, update: { tokenHash } });
    const resultado = await corrida(
      async (tx) => {
        await tx.$queryRaw`SELECT tenantId FROM ops_api_credentials WHERE tenantId = ${d.tenantId} FOR UPDATE`;
        await tx.opsApiCredential.update({ where: { tenantId: d.tenantId }, data: { tokenHash: null } });
      },
      () =>
        db
          .$transaction(async (tx) => {
            await tx.opsApiCredential.findUnique({ where: { tenantId: d.tenantId }, select: { version: true } });
            await validarTokenCompartilhado(tx, { tenantId: d.tenantId, slug: null, tokenHash, compartilhado: true });
            return "passou";
          }, { timeout: 20_000 })
          .catch((e: Error) => e.message)
    );
    expect(resultado).toBe("Token revogado.");
  }, 30_000);
});
