"use server";

// Conferir, baixar e desfazer baixa.
//
// Ficam em `lib` e não ao lado de uma rota porque servem as **duas** telas —
// `/pagar` e `/receber` são a mesma tela com outro sinal, e pendurar as actions
// numa delas faria a outra importar de um vizinho por acidente.

import { revalidatePath } from "next/cache";
import { caminhoDaAcao } from "@/lib/integracoes/omie/virada";
import { acessoDoModulo } from "@/lib/integracoes/omie/gravacaoServidor";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canActOnSector } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { podeConferir, centavosDeDecimal } from "./contas";
import { validarBaixa, saldoEmAberto } from "./baixa/regras";
import { registrarBaixa, quitarConta, apagarBaixa, RecusaDaBaixa, type OrigemDaBaixa } from "./baixa/servidor";
import { MAXIMO_DO_LOTE, separarLote, validarDiaDoLote, type ForaDoLote } from "./baixa/lote";
import { nomeExibicao } from "@/lib/companyName";
import { contaPrevistaEmComum, nomeDaContaBancaria } from "./contaPrevista";
import { ehContaDeAdiantamento, tipoDoAdiantamento, validarUsoDoAdiantamento } from "./adiantamento";
import { temPortaPropria, TIPOS_FORA_DO_CAIXA } from "./tiposDeConta";
import { cartoesParaABaixa, type CartaoParaABaixa } from "./cartaoServidor";
import { disponivelDoAdiantamento } from "./adiantamentoServidor";
import { decimalDeCentavos } from "./manual";
import { instanteDaData } from "./periodo";
import { setoresDoModulo } from "@/lib/modules";
import { motivoDoBloqueioDeBaixa } from "./aprovacao/regras";
import { sincronizarAcordos } from "./cobranca/sincronizar";
import { empresasDasContas, recusaDoFoco } from "@/lib/empresas/focoServidor";
import { encargosDaBaixa, regraQueVale, type RegraComOrigem } from "./baixa/encargos";

// `SECTOR` é o de origem, usado só como padrão. As ações servem `/pagar` e
// `/receber`, que podem estar em setores diferentes num tenant: o gate aceita
// quem atua no setor de qualquer um dos dois, porque a checagem roda antes de
// se saber o tipo do lançamento — e a tela de cada um já barra quem não é dele.
const SECTOR = "bpo";
const MODULOS = ["bpo_contas_pagar", "bpo_contas_receber"];

export type AcaoDeContaState = { error: string } | null;

async function contexto() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { erro: "Não autenticado" as const, ctx: null };
  const setores = await Promise.all(MODULOS.map((m) => setoresDoModulo(ctx.tenantId, m)));
  if (!setores.some((s) => canActOnSector(ctx, s ?? SECTOR))) return { erro: "Sem permissão no BPO" as const, ctx: null };
  return { erro: null, ctx };
}

/** Carrega o lançamento conferindo o tenant, e devolve o que as regras pedem. */
async function contaDoTenant(entryId: string, tenantId: string) {
  const prisma = getPrisma();
  return prisma.financeEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      id: true,
      kind: true,
      status: true,
      paidAt: true,
      amount: true,
      approvalStatus: true,
      companyId: true,
      fiscalDocumentId: true,
      counterparty: { select: { name: true } },
    },
  });
}

/**
 * As contas em conferência junto com estas: a conta que nasceu das duplicatas
 * de uma nota (23/10/2026) é conferida pela nota inteira — as parcelas têm o
 * mesmo fornecedor, a mesma categoria e os valores da mesma nota, e conferir
 * uma é conferir a nota. Devolve os ids pedidos mais as outras parcelas
 * provisórias das mesmas notas. Conta sem nota é só ela.
 */
async function comAsParcelasDaNota(tenantId: string, ids: string[]): Promise<string[]> {
  const prisma = getPrisma();
  const notas = await prisma.financeEntry.findMany({
    where: { id: { in: ids }, tenantId, fiscalDocumentId: { not: null } },
    select: { fiscalDocumentId: true },
  });
  const documentos = [...new Set(notas.flatMap((n) => (n.fiscalDocumentId ? [n.fiscalDocumentId] : [])))];
  if (documentos.length === 0) return ids;
  const irmas = await prisma.financeEntry.findMany({
    where: { tenantId, fiscalDocumentId: { in: documentos }, status: "PROVISORIO" },
    select: { id: true },
  });
  return [...new Set([...ids, ...irmas.map((i) => i.id)])];
}

function revalidar() {
  revalidatePath("/pagar");
  revalidatePath("/receber");
  // Baixa de parcela muda o acordo (cumprido) e tira o título da fila.
  revalidatePath("/cobranca", "layout");
}

export async function conferirConta(entryId: string): Promise<AcaoDeContaState> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { error: erro ?? "Não autenticado" };

  const conta = await contaDoTenant(entryId, ctx.tenantId);
  if (!conta) return { error: "Lançamento não encontrado." };
  // Uma empresa por vez no BPO (21/10/2026): com foco, só grava nele.
  const foraDoFoco = await recusaDoFoco(ctx, [conta.companyId]);
  if (foraDoFoco) return { error: foraDoFoco };

  const veredito = podeConferir(conta);
  if (!veredito.pode) return { error: veredito.motivo };

  const prisma = getPrisma();
  // Parcela de nota: as outras parcelas provisórias da mesma nota vão junto.
  const outras = conta.fiscalDocumentId ? (await comAsParcelasDaNota(ctx.tenantId, [entryId])).filter((id) => id !== entryId) : [];
  const agora = new Date();
  await prisma.financeEntry.update({
    where: { id: entryId },
    data: { status: "CONFERIDO", reviewedById: ctx.userId ?? null, reviewedAt: agora },
  });
  if (outras.length > 0) {
    // O status de novo no `where`: a parcela que alguém pagou no meio-tempo fica como está.
    await prisma.financeEntry.updateMany({
      where: { id: { in: outras }, tenantId: ctx.tenantId, status: "PROVISORIO" },
      data: { status: "CONFERIDO", reviewedById: ctx.userId ?? null, reviewedAt: agora },
    });
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "finance.review",
    entityType: "FinanceEntry",
    entityId: entryId,
    metadata: {
      contraparte: conta.counterparty.name,
      ...(outras.length > 0 ? { fiscalDocumentId: conta.fiscalDocumentId, parcelasDaNota: outras.length + 1 } : {}),
    },
  });

  revalidar();
  return null;
}

export type ResultadoDaConferencia = { error: string } | { ok: true; conferidas: number; puladas: number };

/**
 * Confere as contas marcadas (escolha 12A, 20/10/2026): o "Conferir" saiu da
 * linha para o "⋯" e para a barra das marcadas. A mesma regra da conta a
 * conta (`podeConferir`): só a provisória é conferida; a já conferida, paga
 * ou cancelada fica como está e conta nas puladas.
 */
export async function conferirContasEmLote(valores: string[]): Promise<ResultadoDaConferencia> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { error: erro ?? "Não autenticado" };
  const tenantId = ctx.tenantId;
  const ids = idsDoLote(Array.isArray(valores) ? valores : []);
  if ("erro" in ids) return { error: ids.erro };
  // Com foco (21/10/2026), uma conta de outra empresa recusa o lote inteiro.
  const foraDoFoco = await recusaDoFoco(ctx, empresasDasContas(tenantId, ids));
  if (foraDoFoco) return { error: foraDoFoco };

  const prisma = getPrisma();
  // A parcela de nota leva as outras da mesma nota (23/10) — conferir é pela nota.
  const comAsDaNota = await comAsParcelasDaNota(tenantId, ids);
  const provisorias = await prisma.financeEntry.findMany({
    where: { id: { in: comAsDaNota }, tenantId, status: "PROVISORIO" },
    select: { id: true },
  });
  if (provisorias.length === 0) return { error: "Nenhuma das contas marcadas está a conferir." };

  // O status de novo no `where`: a que alguém conferiu ou pagou no meio-tempo
  // fica como está. O instante marca as que esta chamada conferiu, para a
  // auditoria registrar só elas.
  const agora = new Date();
  await prisma.financeEntry.updateMany({
    where: { id: { in: provisorias.map((c) => c.id) }, tenantId, status: "PROVISORIO" },
    data: { status: "CONFERIDO", reviewedById: ctx.userId ?? null, reviewedAt: agora },
  });
  const conferidas = await prisma.financeEntry.findMany({
    where: { id: { in: provisorias.map((c) => c.id) }, tenantId, status: "CONFERIDO", reviewedAt: agora },
    select: { id: true, counterparty: { select: { name: true } } },
  });

  for (const c of conferidas) {
    await logAudit({
      tenantId,
      userId: ctx.userId,
      action: "finance.review",
      entityType: "FinanceEntry",
      entityId: c.id,
      metadata: { contraparte: c.counterparty.name, emLote: true },
    });
  }

  revalidar();
  const conferidasAgora = new Set(conferidas.map((c) => c.id));
  return { ok: true, conferidas: conferidas.length, puladas: ids.filter((id) => !conferidasAgora.has(id)).length };
}

// ─── Baixa (lote C, 19/10) ─────────────────────────────────────────────────
//
// A baixa deixou de ser só uma data: é um registro com conta bancária, juros,
// multa e desconto, e pode ser parcial — ver `src/lib/financeiro/baixa/`. A
// janela pede os dados (`dadosDaBaixa`), grava (`registrarPagamento`) e
// lista as baixas da conta para desfazer uma a uma (`desfazerBaixa`).

export type BaixaDaConta = {
  id: string;
  dataKey: string;
  principalCentavos: number;
  jurosCentavos: number;
  multaCentavos: number;
  descontoCentavos: number;
  caixaCentavos: number;
  contaNome: string | null;
  observacao: string | null;
  origem: OrigemDaBaixa;
  /** Ligada a uma linha do extrato — desfazer é na conciliação. */
  conciliada: boolean;
};

export type DadosDaBaixa =
  | {
      ok: true;
      kind: "PAGAR" | "RECEBER";
      contraparteNome: string;
      valorCentavos: number;
      saldoCentavos: number;
      /** Motivo de a aprovação por alçada travar a baixa. */
      bloqueio: string | null;
      /**
       * A conta vem do Omie e a empresa ainda é lida de lá (08/12/2026, MEL-1150
       * fase 2, módulo 4): a baixa e o desfazer vão pelo Omie, com prévia. As
       * contas são só as ligadas a uma conta corrente do Omie, e não há
       * adiantamento, cartão nem conta fora do caixa — o Omie pede a conta
       * corrente da baixa. `podeDesfazer`: administrador do setor.
       */
      omie: { empresa: string; podeDesfazer: boolean } | null;
      contas: { id: string; nome: string }[];
      /** A conta corrente prevista no título (lote D, 20/10): a janela já a traz marcada. */
      contaPrevistaId: string | null;
      /**
       * O adiantamento de quem é a conta (lote D, 20/10), quando há disponível:
       * a baixa pode sair dele em vez do banco.
       */
      adiantamento: { contaId: string; nome: string; disponivelCentavos: number } | null;
      /**
       * Os cartões de crédito da empresa (lote D, 20/10), na conta a pagar que
       * não é fatura nem transferência: a baixa pelo cartão entra na fatura do
       * ciclo, e os dias dizem em qual.
       */
      cartoes: CartaoParaABaixa[];
      /**
       * As contas fora do caixa sem porta própria (lote D, 20/10): empréstimo,
       * mútuo, crediário, administradora de cartões. A baixa por elas não mexe
       * no caixa — o dinheiro anda quando elas forem transferidas para o banco.
       */
      outras: { id: string; nome: string }[];
      baixas: BaixaDaConta[];
      /** O vencimento ("AAAA-MM-DD") — os juros e a multa contam a partir dele. */
      vencimentoKey: string;
      /**
       * Juros e multa pelo atraso (22/10/2026): a regra do fornecedor ou
       * cliente, ou a da empresa. Com ela, a janela já vem com juros, multa e
       * desconto calculados pela data; nula, os campos ficam em zero.
       */
      regraDeEncargos: RegraComOrigem | null;
    }
  | { ok: false; erro: string };

/** Contas de dinheiro ativas da empresa — banco e caixinha —, para o "de qual conta saiu". */
async function contasDaEmpresa(tenantId: string, companyId: string) {
  const contas = await getPrisma().bankAccount.findMany({
    // O adiantamento entra à parte, com o disponível de quem é a conta; o cartão
    // também, com os dias da fatura; e as outras fora do caixa, num grupo delas.
    where: { tenantId, companyId, active: true, type: { notIn: [...TIPOS_FORA_DO_CAIXA] } },
    select: { id: true, nickname: true, accountNumber: true, type: true },
    orderBy: { nickname: "asc" },
  });
  return contas.map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) }));
}

/** As contas da empresa ligadas a uma conta corrente do Omie — as que uma baixa no Omie pode usar (08/12/2026). */
async function contasLigadasAoOmie(tenantId: string, companyId: string) {
  const contas = await getPrisma().bankAccount.findMany({
    where: { tenantId, companyId, active: true, omieAccountId: { not: null } },
    select: { id: true, nickname: true, accountNumber: true, type: true },
    orderBy: { nickname: "asc" },
  });
  return contas.map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) }));
}

/** As contas fora do caixa sem porta própria — empréstimo, mútuo, crediário, administradora. */
async function outrasDaEmpresa(tenantId: string, companyId: string) {
  const contas = await getPrisma().bankAccount.findMany({
    where: { tenantId, companyId, active: true, type: { in: TIPOS_FORA_DO_CAIXA.filter((t) => !temPortaPropria(t)) } },
    select: { id: true, nickname: true, accountNumber: true, type: true },
    orderBy: { nickname: "asc" },
  });
  return contas.map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) }));
}

/** O adiantamento disponível do fornecedor (ou cliente) da conta, na conta de adiantamento da empresa. */
async function adiantamentoDaConta(tenantId: string, companyId: string, kind: "PAGAR" | "RECEBER", counterpartyId: string) {
  const tipo = tipoDoAdiantamento(kind);
  const conta = await getPrisma().bankAccount.findFirst({ where: { tenantId, companyId, type: tipo, active: true }, select: { id: true, nickname: true } });
  if (!conta) return null;
  const disponivelCentavos = await disponivelDoAdiantamento(getPrisma(), tenantId, companyId, tipo, counterpartyId);
  return disponivelCentavos > 0 ? { contaId: conta.id, nome: conta.nickname, disponivelCentavos } : null;
}

/** A conta, o saldo, as contas bancárias e as baixas que já tem — o que a janela da baixa precisa. */
export async function dadosDaBaixa(entryId: string): Promise<DadosDaBaixa> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { ok: false, erro: erro ?? "Não autenticado" };
  const conta = await getPrisma().financeEntry.findFirst({
    where: { id: entryId, tenantId: ctx.tenantId },
    select: {
      kind: true,
      status: true,
      amount: true,
      paidPrincipal: true,
      approvalStatus: true,
      companyId: true,
      bankAccountId: true,
      counterpartyId: true,
      cardAccountId: true,
      transferId: true,
      dueDate: true,
      omieTitleId: true,
      omieMovementId: true,
      counterparty: { select: { name: true, lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true } },
      company: { select: { name: true, displayName: true, omieCutoverAt: true, lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true } },
      payments: {
        select: {
          id: true,
          paidAt: true,
          principal: true,
          interest: true,
          fine: true,
          discount: true,
          cash: true,
          note: true,
          origin: true,
          bankAccount: { select: { nickname: true, accountNumber: true } },
          bankMatch: { select: { id: true } },
        },
        orderBy: { paidAt: "asc" },
      },
    },
  });
  if (!conta) return { ok: false, erro: "Lançamento não encontrado." };
  if (conta.status === "CANCELADO") return { ok: false, erro: "Lançamento cancelado não recebe baixa." };
  const valor = centavosDeDecimal(conta.amount);
  // Pelo Omie (08/12/2026, MEL-1150 fase 2): a conta corrente do Omie é obrigatória na baixa.
  const caminho = caminhoDaAcao("baixa", conta, conta.company);
  const peloOmie = caminho.caminho === "omie";
  const acessoNoOmie = peloOmie ? await acessoDoModulo(ctx, conta.kind === "PAGAR" ? "bpo_contas_pagar" : "bpo_contas_receber") : null;
  return {
    ok: true,
    kind: conta.kind,
    contraparteNome: conta.counterparty.name,
    valorCentavos: valor,
    saldoCentavos: saldoEmAberto(valor, centavosDeDecimal(conta.paidPrincipal)),
    bloqueio: caminho.caminho === "travada" ? caminho.motivo : motivoDoBloqueioDeBaixa(conta),
    omie: peloOmie ? { empresa: nomeExibicao(conta.company), podeDesfazer: acessoNoOmie?.acesso.desfazer ?? false } : null,
    contas: peloOmie ? await contasLigadasAoOmie(ctx.tenantId, conta.companyId) : await contasDaEmpresa(ctx.tenantId, conta.companyId),
    contaPrevistaId: conta.bankAccountId,
    adiantamento: peloOmie ? null : await adiantamentoDaConta(ctx.tenantId, conta.companyId, conta.kind, conta.counterpartyId),
    cartoes:
      !peloOmie && conta.kind === "PAGAR" && !conta.cardAccountId && !conta.transferId ? await cartoesParaABaixa(getPrisma(), ctx.tenantId, conta.companyId) : [],
    outras: peloOmie || conta.transferId ? [] : await outrasDaEmpresa(ctx.tenantId, conta.companyId),
    baixas: conta.payments.map((p) => ({
      id: p.id,
      dataKey: saoPauloParts(p.paidAt).dateKey,
      principalCentavos: centavosDeDecimal(p.principal),
      jurosCentavos: centavosDeDecimal(p.interest),
      multaCentavos: centavosDeDecimal(p.fine),
      descontoCentavos: centavosDeDecimal(p.discount),
      caixaCentavos: centavosDeDecimal(p.cash),
      contaNome: p.bankAccount ? `${p.bankAccount.nickname} ${p.bankAccount.accountNumber}` : null,
      observacao: p.note,
      origem: p.origin,
      conciliada: p.bankMatch !== null,
    })),
    vencimentoKey: saoPauloParts(conta.dueDate).dateKey,
    // A transferência entre contas e a fatura do cartão não têm atraso a cobrar.
    regraDeEncargos: conta.transferId || conta.cardAccountId ? null : regraQueVale(conta.company, conta.counterparty),
  };
}

/**
 * Registra uma baixa: o dinheiro saiu (ou entrou) naquele dia, daquela conta,
 * com aquele valor. Parcial quando o valor fica abaixo do saldo — a conta
 * continua em aberto com o resto.
 *
 * A data vem de fora porque **baixa atrasada é comum** — alguém lança na
 * segunda o que pagou na sexta. Pagar direto do `PROVISORIO` é permitido:
 * pagar implica ter conferido.
 */
export async function registrarPagamento(formData: FormData): Promise<{ error: string } | { ok: true; quitada: boolean }> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { error: erro ?? "Não autenticado" };
  const texto = (k: string) => String(formData.get(k) ?? "").trim();
  const entryId = texto("entryId");
  const tenantId = ctx.tenantId;
  const prisma = getPrisma();

  const conta = await prisma.financeEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      id: true,
      kind: true,
      status: true,
      amount: true,
      paidPrincipal: true,
      approvalStatus: true,
      companyId: true,
      counterpartyId: true,
      counterparty: { select: { name: true } },
    },
  });
  if (!conta) return { error: "Lançamento não encontrado." };
  // Uma empresa por vez no BPO (21/10/2026): com foco, só grava nele.
  const foraDoFoco = await recusaDoFoco(ctx, [conta.companyId]);
  if (foraDoFoco) return { error: foraDoFoco };
  if (conta.status === "CANCELADO") return { error: "Lançamento cancelado não volta a ser conta." };
  // Aprovação por alçada: aguardando ou reprovada não sai do caixa — nem em parte.
  const bloqueio = motivoDoBloqueioDeBaixa(conta);
  if (bloqueio) return { error: bloqueio };

  const saldo = saldoEmAberto(centavosDeDecimal(conta.amount), centavosDeDecimal(conta.paidPrincipal));
  const v = validarBaixa(
    { data: texto("data"), principal: texto("valor"), juros: texto("juros"), multa: texto("multa"), desconto: texto("desconto") },
    saldo,
    saoPauloParts(new Date()).dateKey
  );
  if (!v.ok) return { error: v.erro };
  const d = v.dados;

  const contaBancariaId = texto("contaBancariaId") || null;
  let peloAdiantamento: ReturnType<typeof tipoDoAdiantamento> | null = null;
  if (contaBancariaId) {
    const banco = await prisma.bankAccount.findFirst({ where: { id: contaBancariaId, tenantId, companyId: conta.companyId }, select: { id: true, type: true } });
    if (!banco) return { error: "Conta bancária não encontrada nesta empresa." };
    // Pela conta de adiantamento (lote D, 20/10): a do tipo da conta, até o disponível de quem é a conta.
    if (ehContaDeAdiantamento(banco.type)) {
      if (banco.type !== tipoDoAdiantamento(conta.kind)) return { error: "Esse adiantamento é do outro lado — escolha o de fornecedores numa conta a pagar, e o de clientes numa a receber." };
      peloAdiantamento = banco.type;
    }
  }
  const observacao = texto("observacao").slice(0, 255) || null;

  let gravada: { paymentId: string; quitada: boolean };
  try {
    gravada = await prisma.$transaction(async (tx) => {
      if (peloAdiantamento) {
        // O disponível lido na transação: dois usos ao mesmo tempo não passam do que há.
        const disponivel = await disponivelDoAdiantamento(tx, tenantId, conta.companyId, peloAdiantamento, conta.counterpartyId);
        const uso = validarUsoDoAdiantamento({ usoCentavos: d.caixaCentavos, disponivelCentavos: disponivel, contraparteNome: conta.counterparty.name });
        if (!uso.ok) throw new RecusaDaBaixa(uso.erro);
      }
      const b = await registrarBaixa(tx, {
        tenantId,
        entryId,
        paidAt: instanteDaData(d.dataKey),
        principalCentavos: d.principalCentavos,
        jurosCentavos: d.jurosCentavos,
        multaCentavos: d.multaCentavos,
        descontoCentavos: d.descontoCentavos,
        bankAccountId: contaBancariaId,
        note: observacao,
        origin: "MANUAL",
        userId: ctx.userId ?? null,
      });
      // A baixa que quita a última parcela de um acordo cumpre o acordo.
      await sincronizarAcordos(tx, tenantId, [entryId]);
      return b;
    });
  } catch (err) {
    if (err instanceof RecusaDaBaixa) return { error: err.message };
    throw err;
  }

  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "finance.pay",
    entityType: "FinanceEntry",
    entityId: entryId,
    metadata: {
      kind: conta.kind,
      contraparte: conta.counterparty.name,
      pagoEm: d.dataKey,
      valor: decimalDeCentavos(d.principalCentavos),
      ...(d.jurosCentavos ? { juros: decimalDeCentavos(d.jurosCentavos) } : {}),
      ...(d.multaCentavos ? { multa: decimalDeCentavos(d.multaCentavos) } : {}),
      ...(d.descontoCentavos ? { desconto: decimalDeCentavos(d.descontoCentavos) } : {}),
      total: decimalDeCentavos(d.caixaCentavos),
      parcial: !gravada.quitada,
      contaBancaria: contaBancariaId,
      baixa: gravada.paymentId,
    },
  });

  revalidar();
  return { ok: true, quitada: gravada.quitada };
}

// ─── Baixa em lote (fila do BPO, 19/10) ──────────────────────────────────────
//
// As contas marcadas na tela, cada uma pelo saldo, num dia só — ver
// `baixa/lote.ts`. A janela pede o que vai entrar (`dadosDaBaixaEmLote`) e
// grava (`registrarPagamentosEmLote`).

export type ContaDoLote = {
  id: string;
  contraparteNome: string;
  empresaId: string;
  empresaNome: string;
  vencimentoKey: string;
  saldoCentavos: number;
  /**
   * Juros e multa no lote (22/10/2026): a regra que vale para a conta — a do
   * fornecedor ou cliente, senão a da empresa —, como na janela de uma conta.
   * Nula sem regra, e na transferência e na fatura do cartão.
   */
  regraDeEncargos: RegraComOrigem | null;
  /**
   * Vem do Omie, e a empresa ainda é lida de lá (08/12/2026, MEL-1150 fase 2):
   * a baixa vai pelo Omie, com prévia, pelo saldo e sem juros pela regra.
   */
  peloOmie: boolean;
};

export type DadosDoLote =
  | {
      ok: true;
      kind: "PAGAR" | "RECEBER";
      entram: ContaDoLote[];
      ficam: ForaDoLote[];
      /**
       * As empresas das contas que entram, com as contas bancárias de cada uma
       * e a prevista quando todas as contas dela no lote preveem a mesma.
       */
      empresas: { id: string; nome: string; contas: { id: string; nome: string }[]; contaPrevistaId: string | null }[];
    }
  | { ok: false; erro: string };

function idsDoLote(valores: unknown[]): string[] | { erro: string } {
  const ids = [...new Set(valores.map((v) => String(v ?? "")).filter(Boolean))];
  if (ids.length === 0) return { erro: "Marque ao menos uma conta." };
  if (ids.length > MAXIMO_DO_LOTE) return { erro: `No máximo ${MAXIMO_DO_LOTE} contas por lote.` };
  return ids;
}

/** As contas do lote, separadas no que entra e no que fica — a janela e a gravação leem igual. */
async function lerLote(tenantId: string, ids: string[]) {
  const linhas = await getPrisma().financeEntry.findMany({
    where: { id: { in: ids }, tenantId },
    select: {
      id: true,
      kind: true,
      status: true,
      amount: true,
      paidPrincipal: true,
      approvalStatus: true,
      dueDate: true,
      companyId: true,
      omieTitleId: true,
      omieMovementId: true,
      transferId: true,
      cardAccountId: true,
      company: { select: { name: true, displayName: true, omieCutoverAt: true, lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true } },
      counterparty: { select: { name: true, lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true } },
    },
    orderBy: { dueDate: "asc" },
  });
  const tipos = new Set(linhas.map((l) => l.kind));
  const separadas = separarLote(
    linhas.map((l) => {
      // A do Omie entra e vai pelo Omie (08/12/2026, MEL-1150 fase 2); o
      // movimento de conta corrente do Omie continua de fora até a virada.
      const caminho = caminhoDaAcao("baixa", l, l.company);
      return {
        id: l.id,
        contraparteNome: l.counterparty.name,
        empresaId: l.companyId,
        empresaNome: nomeExibicao(l.company),
        vencimentoKey: saoPauloParts(l.dueDate).dateKey,
        status: l.status,
        saldoCentavos: saldoEmAberto(centavosDeDecimal(l.amount), centavosDeDecimal(l.paidPrincipal)),
        bloqueio: caminho.caminho === "travada" ? caminho.motivo : motivoDoBloqueioDeBaixa(l),
        peloOmie: caminho.caminho === "omie",
        // A transferência entre contas e a fatura do cartão não têm atraso a cobrar (como em `dadosDaBaixa`).
        regraDeEncargos: l.transferId || l.cardAccountId ? null : regraQueVale(l.company, l.counterparty),
      };
    })
  );
  return { linhas, tipos, ...separadas };
}

/** O que a janela da baixa em lote mostra: as que entram, as que ficam e as contas bancárias. */
export async function dadosDaBaixaEmLote(valores: string[]): Promise<DadosDoLote> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { ok: false, erro: erro ?? "Não autenticado" };
  const ids = idsDoLote(Array.isArray(valores) ? valores : []);
  if ("erro" in ids) return { ok: false, erro: ids.erro };
  const lote = await lerLote(ctx.tenantId, ids);
  if (lote.linhas.length !== ids.length) return { ok: false, erro: "Alguma conta marcada não existe mais — atualize a tela." };
  if (lote.tipos.size > 1) return { ok: false, erro: "Marque só contas a pagar ou só contas a receber." };
  const empresas = [...new Map(lote.entram.map((c) => [c.empresaId, c.empresaNome])).entries()];
  const previstas = await getPrisma().financeEntry.findMany({
    where: { id: { in: lote.entram.map((c) => c.id) }, tenantId: ctx.tenantId },
    select: { companyId: true, bankAccountId: true },
  });
  return {
    ok: true,
    kind: lote.linhas[0]!.kind,
    entram: lote.entram.map(({ id, contraparteNome, empresaId, empresaNome, vencimentoKey, saldoCentavos, regraDeEncargos, peloOmie }) => ({
      id,
      contraparteNome,
      empresaId,
      empresaNome,
      vencimentoKey,
      saldoCentavos,
      // Pelo Omie, o lote quita o saldo sem juros pela regra.
      regraDeEncargos: peloOmie ? null : regraDeEncargos,
      peloOmie,
    })),
    ficam: lote.ficam,
    empresas: await Promise.all(
      empresas.map(async ([id, nome]) => ({
        id,
        nome,
        // Empresa lida do Omie: só as contas ligadas a uma conta corrente de lá.
        contas: lote.entram.some((c) => c.empresaId === id && c.peloOmie) ? await contasLigadasAoOmie(ctx.tenantId, id) : await contasDaEmpresa(ctx.tenantId, id),
        contaPrevistaId: contaPrevistaEmComum(previstas.filter((p) => p.companyId === id).map((p) => p.bankAccountId)),
      }))
    ),
  };
}

export type ResultadoDoLote =
  | { error: string }
  | { ok: true; baixadas: number; totalCentavos: number; recusadas: ForaDoLote[] };

/**
 * Baixa as contas marcadas pelo saldo de cada uma, no dia informado, com a
 * conta bancária da empresa de cada uma (`conta:<empresaId>`, opcional).
 *
 * Uma transação por conta: a que foi recusada — paga por outra pessoa no
 * meio-tempo, aprovação pendente — vai para `recusadas`, e as outras seguem.
 * O registro (`quitarConta`) relê o saldo com a conta travada, então a conta
 * que alguém pagou em parte enquanto a janela estava aberta é quitada pelo que
 * falta, e não pelo saldo que a janela mostrou.
 *
 * `encargos=1` (22/10/2026): cada conta leva juros, multa e desconto pela
 * regra dela (lida aqui, no banco), pelo vencimento dela e pelo dia do lote,
 * sobre o saldo relido com a conta travada. O total que a janela mostrou é só
 * prévia — o formulário não manda valor de encargo nenhum.
 */
export async function registrarPagamentosEmLote(formData: FormData): Promise<ResultadoDoLote> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { error: erro ?? "Não autenticado" };
  const tenantId = ctx.tenantId;
  const ids = idsDoLote(formData.getAll("entryIds"));
  if ("erro" in ids) return { error: ids.erro };
  const dia = validarDiaDoLote(String(formData.get("data") ?? ""), saoPauloParts(new Date()).dateKey);
  if (!dia.ok) return { error: dia.erro };

  const lote = await lerLote(tenantId, ids);
  if (lote.linhas.length !== ids.length) return { error: "Alguma conta marcada não existe mais — atualize a tela." };
  // Com foco (21/10/2026), uma conta de outra empresa recusa o lote inteiro.
  const foraDoFoco = await recusaDoFoco(ctx, [...new Set(lote.linhas.map((c) => c.companyId))]);
  if (foraDoFoco) return { error: foraDoFoco };
  if (lote.tipos.size > 1) return { error: "Marque só contas a pagar ou só contas a receber." };
  if (lote.entram.length === 0) return { error: "Nenhuma das contas marcadas pode ser baixada." };

  // A conta bancária de cada empresa, conferida: só conta ativa da própria empresa.
  const bancoDa = new Map<string, string | null>();
  for (const empresaId of new Set(lote.entram.map((c) => c.empresaId))) {
    const escolhida = String(formData.get(`conta:${empresaId}`) ?? "").trim() || null;
    if (escolhida) {
      // Em lote, só banco: o adiantamento e o cartão se usam na baixa de uma conta.
      const banco = await getPrisma().bankAccount.findFirst({
        where: { id: escolhida, tenantId, companyId: empresaId, active: true, type: { notIn: [...TIPOS_FORA_DO_CAIXA] } },
        select: { id: true },
      });
      if (!banco) return { error: "Conta bancária não encontrada na empresa — atualize a tela." };
    }
    bancoDa.set(empresaId, escolhida);
  }
  const observacao = String(formData.get("observacao") ?? "").trim().slice(0, 255) || null;
  const paidAt = instanteDaData(dia.dataKey);
  const comEncargos = String(formData.get("encargos") ?? "") === "1";

  const recusadas: ForaDoLote[] = [...lote.ficam];
  let baixadas = 0;
  let totalCentavos = 0;
  for (const c of lote.entram) {
    // A do Omie vai pelo Omie, com prévia (`confirmarLoteNoOmie`, 08/12/2026):
    // a janela do lote a manda à parte; aqui ela não se baixa no Connect.
    if (c.peloOmie) {
      recusadas.push({ id: c.id, contraparteNome: c.contraparteNome, motivo: "Vem do Omie: a baixa vai pelo Omie, com a prévia da janela do lote." });
      continue;
    }
    try {
      const regra = comEncargos ? c.regraDeEncargos : null;
      let encargos = { jurosCentavos: 0, multaCentavos: 0, descontoCentavos: 0 };
      const b = await getPrisma().$transaction(async (tx) => {
        const gravada = await quitarConta(
          tx,
          {
            tenantId,
            entryId: c.id,
            paidAt,
            bankAccountId: bancoDa.get(c.empresaId) ?? null,
            note: observacao,
            origin: "MANUAL",
            userId: ctx.userId || null,
          },
          regra
            ? (saldo) => {
                const e = encargosDaBaixa({ principalCentavos: saldo, vencimentoKey: c.vencimentoKey, pagamentoKey: dia.dataKey }, regra);
                encargos = { jurosCentavos: e.jurosCentavos, multaCentavos: e.multaCentavos, descontoCentavos: e.descontoCentavos };
                return encargos;
              }
            : undefined
        );
        await sincronizarAcordos(tx, tenantId, [c.id]);
        return gravada;
      });
      baixadas++;
      totalCentavos += b.caixaCentavos;
      await logAudit({
        tenantId,
        userId: ctx.userId,
        action: "finance.pay",
        entityType: "FinanceEntry",
        entityId: c.id,
        metadata: {
          kind: lote.linhas[0]!.kind,
          contraparte: c.contraparteNome,
          pagoEm: dia.dataKey,
          valor: b.principal.toString(),
          ...(encargos.jurosCentavos ? { juros: decimalDeCentavos(encargos.jurosCentavos) } : {}),
          ...(encargos.multaCentavos ? { multa: decimalDeCentavos(encargos.multaCentavos) } : {}),
          ...(encargos.descontoCentavos ? { desconto: decimalDeCentavos(encargos.descontoCentavos) } : {}),
          total: decimalDeCentavos(b.caixaCentavos),
          ...(regra ? { encargosPelaRegra: regra.origem } : {}),
          contaBancaria: bancoDa.get(c.empresaId) ?? null,
          baixa: b.paymentId,
          emLote: true,
        },
      });
    } catch (err) {
      if (!(err instanceof RecusaDaBaixa)) throw err;
      recusadas.push({ id: c.id, contraparteNome: c.contraparteNome, motivo: err.message });
    }
  }

  revalidar();
  return { ok: true, baixadas, totalCentavos, recusadas };
}

/**
 * Desfaz uma baixa. Existe porque a alternativa seria corrigir a data por cima
 * e sobrescrever em silêncio o pagamento real — desfazer e refazer deixa
 * rastro no AuditLog. Baixa conciliada se desfaz na conciliação, que devolve a
 * linha do extrato junto.
 */
export async function desfazerBaixa(paymentId: string): Promise<AcaoDeContaState> {
  const { erro, ctx } = await contexto();
  if (erro || !ctx?.tenantId) return { error: erro ?? "Não autenticado" };
  const tenantId = ctx.tenantId;
  const prisma = getPrisma();
  const baixa = await prisma.financeEntryPayment.findFirst({
    where: { id: paymentId, tenantId },
    select: { entryId: true, principal: true, cash: true, paidAt: true, entry: { select: { companyId: true, counterparty: { select: { name: true } } } } },
  });
  if (!baixa) return { error: "Baixa não encontrada — atualize a tela." };
  // Uma empresa por vez no BPO (21/10/2026): com foco, só grava nele.
  const foraDoFoco = await recusaDoFoco(ctx, [baixa.entry.companyId]);
  if (foraDoFoco) return { error: foraDoFoco };

  try {
    await prisma.$transaction(async (tx) => {
      await apagarBaixa(tx, paymentId, tenantId);
      // Parcela de acordo cumprido que deixa de estar paga devolve o acordo a ativo.
      await sincronizarAcordos(tx, tenantId, [baixa.entryId]);
    });
  } catch (err) {
    if (err instanceof RecusaDaBaixa) return { error: err.message };
    throw err;
  }

  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "finance.unpay",
    entityType: "FinanceEntry",
    entityId: baixa.entryId,
    metadata: {
      contraparte: baixa.entry.counterparty.name,
      valor: baixa.principal.toString(),
      total: baixa.cash.toString(),
      pagoEm: saoPauloParts(baixa.paidAt).dateKey,
    },
  });

  revalidar();
  return null;
}
