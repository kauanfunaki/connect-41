// O espelho dos recebimentos de NF-e do Omie (08/12/2026, módulo 5 do plano do
// BPO, MEL-1150, fase 2: Compras, a parte de leitura). A tradução das respostas
// e as regras da tela estão em ./recebimentos.ts.
//
// No jeito do espelho da Produção (`producaoServidor.ts`, FUN-1227): a última
// leitura fica no banco — os recebimentos e os itens de cada um — e a tela e o
// relatório "Compras por categoria" leem de lá, sempre na hora. A leitura do
// Omie roda por fora da tela, pela fila (`chamarOmieNaFila`):
//
// - de madrugada, pela rota de cron do Omie (`/api/cron/omie-notas`), entre 2h
//   e 6h, depois da Produção: as empresas que ainda não foram lidas no dia;
// - pelo "Atualizar do Omie", em segundo plano;
// - na primeira abertura da empresa (nas Notas a receber ou no relatório), que
//   também a põe na fila da madrugada.
//
// A janela é longa (o relatório do BPO vai de 2024 a 2026): as notas emitidas
// desde 1º de janeiro de dois anos atrás. Ler a janela inteira toda vez seria
// pesado; por isso a leitura completa roda uma vez por semana (e na primeira),
// e nas outras só o que foi incluído ou alterado no Omie desde a última
// (`dtAltDe`). A completa apaga e regrava tudo — é ela que tira do espelho a
// nota que sumiu do Omie; a do que mudou troca só as notas que vieram.
//
// Só leitura no Omie: `produtos/recebimentonfe` › ListarRecebimentos (com
// cExibirDetalhes "S", que traz os itens), e ConsultarRecebimento só para a
// nota que a lista mandar sem os itens, com teto. Nada volta para o Omie.
//
// Uma leitura por vez por empresa: quem pede no meio recebe a que já está
// andando. O botão espera um minuto depois da última (a mesma consulta em
// menos de 60 s não traz dado no Omie).

import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { inicioDoDiaEmSaoPaulo } from "@/lib/ia/chat/regras";
import { ErroDoOmie } from "./cliente";
import { contaDaEmpresa } from "./emissaoServidor";
import { chamarOmieNaFila, pausaPedidaPeloOmie } from "./fila";
import { INTERVALO_DO_OMIE_MS, type ComoComecou } from "./atualizacaoDoEstoque";
import { semRegistros } from "./producaoServidor";
import { empresaLidaDoOmie } from "./viradaServidor";
import {
  diasAntes,
  filtroDaLeitura,
  lerPaginaDeRecebimentos,
  lerRecebimentoDoOmie,
  lerSituacaoGravada,
  precisaDeLeituraCompleta,
  type NotaNoAcervo,
  type ParcelaDoRecebimento,
  type Recebimento,
} from "./recebimentos";

type Credencial = Parameters<typeof chamarOmieNaFila>[0];

/** Páginas de 50 (a listagem com os detalhes é pesada; o Omie aceita até 100). */
const RECEBIMENTOS_POR_PAGINA = 50;
/** Até 5.000 notas numa leitura completa. */
const MAXIMO_DE_PAGINAS = 100;
/** Notas que a lista mandou sem os itens e que a leitura consulta uma a uma. */
const MAXIMO_DE_CONSULTAS = 60;
/** O prazo da leitura inteira, em segundo plano. */
export const PRAZO_DA_LEITURA_MS = 10 * 60_000;
const PRAZO_DA_CHAMADA_MS = 30_000;
/** "lendo" mais velho que isso é leitura que morreu com o processo (deploy, reinício). */
const LEITURA_PRESA_MS = PRAZO_DA_LEITURA_MS + 5 * 60_000;
/** Empresas lidas por chamada do cron, de madrugada. */
const EMPRESAS_POR_RODADA = 4;

export type Gatilho = ComoComecou;

export type SituacaoDaLeituraDasNotas = {
  lendo: boolean;
  comecouEm: Date | null;
  /** O início da última leitura que deu certo — a hora dos números na tela. */
  lidaEm: Date | null;
  /** O fim da leitura mais recente que terminou, tenha dado certo ou não. */
  terminouEm: Date | null;
  /** A última leitura falhou (as notas na tela, se houver, são as anteriores). */
  erro: string | null;
  cortada: boolean;
  gatilho: Gatilho;
};

export type ResultadoDaLeitura = { ok: true; notas: number; itens: number; completa: boolean } | { ok: false; erro: string };

export type PedidoDeLeitura =
  | { ok: true; jaLendo: boolean; leitura: Promise<ResultadoDaLeitura> }
  | { ok: false; erro: string; semConta?: boolean };

const emAndamento = new Map<string, Promise<ResultadoDaLeitura>>();

/** Só para teste. */
export function esquecerLeiturasDasNotas(): void {
  emAndamento.clear();
}

class PrazoDaLeitura extends Error {
  constructor() {
    super(`O Omie não terminou de mandar as notas de entrada em ${PRAZO_DA_LEITURA_MS / 60_000} minutos. As notas anteriores continuam na tela; tente de novo mais tarde.`);
  }
}

function restanteDoPrazo(limite: number): number {
  const restante = limite - Date.now();
  if (restante <= 0) throw new PrazoDaLeitura();
  return Math.min(PRAZO_DA_CHAMADA_MS, restante);
}

type LidoDoOmie = { recebimentos: Recebimento[]; cortada: boolean; completa: boolean; semItens: Set<string> };

async function lerDoOmie(cred: Credencial, filtro: Record<string, string>, completa: boolean, limite: number): Promise<LidoDoOmie> {
  const porId = new Map<string, Recebimento>();
  let cortada = true;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "produtos/recebimentonfe",
        "ListarRecebimentos",
        { nPagina: pagina, nRegistrosPorPagina: RECEBIMENTOS_POR_PAGINA, cExibirDetalhes: "S", ...filtro },
        { timeoutMs: restanteDoPrazo(limite) }
      );
    } catch (err) {
      if (semRegistros(err)) {
        cortada = false;
        break;
      }
      if (Date.now() >= limite) throw new PrazoDaLeitura();
      throw err;
    }
    const lida = lerPaginaDeRecebimentos(corpo);
    for (const r of lida.recebimentos) porId.set(r.id, r);
    if (pagina >= lida.totalDePaginas) {
      cortada = false;
      break;
    }
  }

  // A nota que a lista mandou sem os itens: o ConsultarRecebimento dela, com
  // teto. A que falhar fica sem itens (marcada), sem derrubar a leitura.
  const semItens = new Set<string>();
  const faltando = [...porId.values()].filter((r) => !r.itensVieram);
  for (const r of faltando.slice(0, MAXIMO_DE_CONSULTAS)) {
    try {
      const corpo = await chamarOmieNaFila(cred, "produtos/recebimentonfe", "ConsultarRecebimento", { nIdReceb: Number(r.id) }, { timeoutMs: restanteDoPrazo(limite) });
      const lida = lerRecebimentoDoOmie(corpo);
      if (lida && lida.itensVieram) porId.set(r.id, lida);
      else semItens.add(r.id);
    } catch (err) {
      if (err instanceof PrazoDaLeitura || pausaPedidaPeloOmie(err)) throw err;
      semItens.add(r.id);
    }
  }
  for (const r of faltando.slice(MAXIMO_DE_CONSULTAS)) semItens.add(r.id);
  return { recebimentos: [...porId.values()], cortada, completa, semItens };
}

const LOTE = 500;
const dataDoBanco = (key: string | null) => (key ? new Date(`${key}T00:00:00.000Z`) : null);
const decimal = (n: number | null) => (n === null ? null : n);

function linhas(tenantId: string, companyId: string, lido: LidoDoOmie, agora: Date) {
  const notas: Prisma.OmieGoodsReceiptCreateManyInput[] = [];
  const itens: Prisma.OmieGoodsReceiptItemCreateManyInput[] = [];
  for (const r of lido.recebimentos) {
    const id = randomUUID();
    notas.push({
      id,
      tenantId,
      companyId,
      omieReceiptId: r.id,
      stage: r.etapa,
      status: r.situacao,
      omieSupplierId: r.fornecedorId,
      supplierName: r.fornecedor,
      supplierDocument: r.documento,
      accessKey: r.chave,
      number: r.numero,
      series: r.serie,
      model: r.modelo,
      issueDate: dataDoBanco(r.emissao),
      totalAmount: decimal(r.valor),
      productsAmount: decimal(r.totalDosProdutos),
      operationNature: r.natureza,
      categoryCode: r.categoria,
      registerDate: dataDoBanco(r.registro),
      includedDate: dataDoBanco(r.incluidaEm),
      receivedDate: dataDoBanco(r.recebidaEm),
      installments: r.parcelas,
      itemsMissing: lido.semItens.has(r.id),
      fetchedAt: agora,
    });
    const vistos = new Set<string>();
    for (const i of r.itens) {
      // O mesmo id duas vezes na mesma nota (não deveria): vale o primeiro.
      if (vistos.has(i.id)) continue;
      vistos.add(i.id);
      itens.push({
        tenantId,
        companyId,
        receiptId: id,
        omieItemId: i.id,
        sequence: i.sequencia,
        omieProductId: i.produtoId,
        productCode: i.codigo,
        productDescription: i.descricao,
        ncm: i.ncm,
        cfop: i.cfop,
        entryCfop: i.cfopDeEntrada,
        unit: i.unidade,
        quantity: decimal(i.quantidade),
        unitPrice: decimal(i.precoUnitario),
        totalAmount: decimal(i.valor),
        categoryCode: i.categoria,
        omiePurchaseOrderId: i.pedidoId,
        purchaseOrderNumber: i.pedidoNumero,
        ignored: i.ignorado,
        fetchedAt: agora,
      });
    }
  }
  return { notas, itens };
}

async function gravar(tenantId: string, companyId: string, lido: LidoDoOmie, agora: Date, terminouEm: Date): Promise<{ notas: number; itens: number }> {
  const prisma = getPrisma();
  const { notas, itens } = linhas(tenantId, companyId, lido, agora);
  return prisma.$transaction(
    async (tx) => {
      if (lido.completa) {
        await tx.omieGoodsReceiptItem.deleteMany({ where: { tenantId, companyId } });
        await tx.omieGoodsReceipt.deleteMany({ where: { tenantId, companyId } });
      } else {
        // Só as que vieram: saem as versões antigas delas (os itens vão junto).
        const ids = lido.recebimentos.map((r) => r.id);
        for (let i = 0; i < ids.length; i += LOTE) {
          const fatia = ids.slice(i, i + LOTE);
          await tx.omieGoodsReceiptItem.deleteMany({ where: { tenantId, companyId, receipt: { omieReceiptId: { in: fatia } } } });
          await tx.omieGoodsReceipt.deleteMany({ where: { tenantId, companyId, omieReceiptId: { in: fatia } } });
        }
      }
      for (let i = 0; i < notas.length; i += LOTE) await tx.omieGoodsReceipt.createMany({ data: notas.slice(i, i + LOTE), skipDuplicates: true });
      for (let i = 0; i < itens.length; i += LOTE) await tx.omieGoodsReceiptItem.createMany({ data: itens.slice(i, i + LOTE), skipDuplicates: true });
      const [totalDeNotas, totalDeItens] = await Promise.all([tx.omieGoodsReceipt.count({ where: { tenantId, companyId } }), tx.omieGoodsReceiptItem.count({ where: { tenantId, companyId } })]);
      await tx.omieGoodsReceiptRead.update({
        where: { companyId },
        data: {
          status: "ok",
          finishedAt: terminouEm,
          lastSuccessAt: agora,
          ...(lido.completa ? { lastFullAt: agora, truncated: lido.cortada } : lido.cortada ? { truncated: true } : {}),
          receiptCount: totalDeNotas,
          itemCount: totalDeItens,
          error: null,
        },
      });
      return { notas: totalDeNotas, itens: totalDeItens };
    },
    { timeout: 120_000 }
  );
}

function mensagemDoErro(err: unknown): string {
  if (err instanceof PrazoDaLeitura) return err.message;
  const m = err instanceof ErroDoOmie || err instanceof Error ? err.message : "erro desconhecido";
  return `Não deu para ler as notas de entrada no Omie: ${m}`;
}

type Plano = { cred: Credencial; completa: boolean; desdeKey: string | null };

async function executar(p: { tenantId: string; companyId: string; plano: Plano; agora: Date }): Promise<ResultadoDaLeitura> {
  const limite = Date.now() + PRAZO_DA_LEITURA_MS;
  const hojeKey = saoPauloParts(p.agora).dateKey;
  try {
    const filtro = p.plano.completa || !p.plano.desdeKey ? filtroDaLeitura({ completa: true, hojeKey }) : filtroDaLeitura({ completa: false, hojeKey, desdeKey: p.plano.desdeKey });
    const lido = await lerDoOmie(p.plano.cred, filtro, p.plano.completa || !p.plano.desdeKey, limite);
    const r = await gravar(p.tenantId, p.companyId, lido, p.agora, new Date());
    return { ok: true, notas: r.notas, itens: r.itens, completa: lido.completa };
  } catch (err) {
    const erro = mensagemDoErro(err);
    await getPrisma()
      .omieGoodsReceiptRead.update({ where: { companyId: p.companyId }, data: { status: "erro", finishedAt: new Date(), error: erro.slice(0, 500) } })
      .catch(() => undefined);
    return { ok: false, erro };
  }
}

async function preparar(tenantId: string, companyId: string, gatilho: Gatilho, agora: Date): Promise<{ ok: true; plano: Plano } | { ok: false; erro: string; semConta?: boolean }> {
  const prisma = getPrisma();
  const [c, anterior] = await Promise.all([
    contaDaEmpresa(tenantId, companyId),
    prisma.omieGoodsReceiptRead.findUnique({ where: { companyId }, select: { tenantId: true, finishedAt: true, lastSuccessAt: true, lastFullAt: true } }),
  ]);
  if (anterior && anterior.tenantId !== tenantId) return { ok: false, erro: "Empresa não encontrada." };
  if (!c.ok) {
    if (anterior) await prisma.omieGoodsReceiptRead.update({ where: { companyId }, data: { status: "erro", finishedAt: agora, error: c.erro.slice(0, 500) } });
    return { ok: false, erro: c.erro, semConta: true };
  }
  if (gatilho === "botao" && anterior?.finishedAt && agora.getTime() - anterior.finishedAt.getTime() < INTERVALO_DO_OMIE_MS) {
    const libera = new Date(anterior.finishedAt.getTime() + INTERVALO_DO_OMIE_MS);
    const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(libera);
    return { ok: false, erro: `O Omie só responde a mesma consulta depois de um minuto. Tente de novo às ${hora}.` };
  }
  await prisma.omieGoodsReceiptRead.upsert({
    where: { companyId },
    create: { tenantId, companyId, status: "lendo", trigger: gatilho, startedAt: agora },
    update: { status: "lendo", trigger: gatilho, startedAt: agora, error: null },
  });
  const completa = precisaDeLeituraCompleta(anterior?.lastFullAt ?? null, agora) || !anterior?.lastSuccessAt;
  const desdeKey = anterior?.lastSuccessAt ? diasAntes(saoPauloParts(anterior.lastSuccessAt).dateKey, 1) : null;
  return { ok: true, plano: { cred: c.conta.cred, completa, desdeKey } };
}

/**
 * Pede a leitura das notas de entrada da empresa e devolve sem esperar o Omie:
 * a situação já está "lendo" no banco quando esta função volta, e `leitura` é
 * a promessa do fim (que nunca rejeita). Com uma leitura da empresa andando,
 * devolve a mesma.
 */
export function pedirLeituraDasNotas(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<PedidoDeLeitura> {
  const andando = emAndamento.get(companyId);
  if (andando) return Promise.resolve({ ok: true, jaLendo: true, leitura: andando });

  let soltar: (r: ResultadoDaLeitura) => void = () => undefined;
  const leitura = new Promise<ResultadoDaLeitura>((resolve) => (soltar = resolve));
  emAndamento.set(companyId, leitura);
  void leitura.finally(() => {
    if (emAndamento.get(companyId) === leitura) emAndamento.delete(companyId);
  });

  const agora = opcoes.agora ?? new Date();
  return preparar(tenantId, companyId, gatilho, agora).then(
    (prep): PedidoDeLeitura => {
      if (!prep.ok) {
        soltar({ ok: false, erro: prep.erro });
        return prep;
      }
      void executar({ tenantId, companyId, plano: prep.plano, agora }).then(soltar);
      return { ok: true, jaLendo: false, leitura };
    },
    (err): PedidoDeLeitura => {
      const erro = mensagemDoErro(err);
      soltar({ ok: false, erro });
      return { ok: false, erro };
    }
  );
}

/** Pede e espera o fim — para o cron e os testes. */
export async function lerNotasDoOmie(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<ResultadoDaLeitura> {
  const pedido = await pedirLeituraDasNotas(tenantId, companyId, gatilho, opcoes);
  return pedido.ok ? pedido.leitura : { ok: false, erro: pedido.erro };
}

export type ResumoDaMadrugada = { foraDoHorario: true } | { foraDoHorario: false; lidas: { companyId: string; ok: boolean }[] };

/**
 * A rodada da madrugada (pelo cron, a cada 30 minutos, depois da Produção):
 * entre 2h e 6h de Brasília, as empresas cuja última tentativa foi antes de
 * hoje — as que alguém já abriu nas Notas a receber ou no relatório. Poucas
 * por rodada.
 */
export async function lerNotasDaMadrugada(agora = new Date()): Promise<ResumoDaMadrugada> {
  const { hour } = saoPauloParts(agora);
  if (hour < 2 || hour >= 6) return { foraDoHorario: true };
  const inicioDoDia = inicioDoDiaEmSaoPaulo(agora);
  const presa = new Date(agora.getTime() - LEITURA_PRESA_MS);
  const fila = await getPrisma().omieGoodsReceiptRead.findMany({
    where: {
      AND: [
        { OR: [{ finishedAt: null }, { finishedAt: { lt: inicioDoDia } }] },
        { OR: [{ status: { not: "lendo" } }, { startedAt: { lt: presa } }] },
      ],
    },
    orderBy: { finishedAt: "asc" },
    take: EMPRESAS_POR_RODADA,
    select: { tenantId: true, companyId: true },
  });
  const lidas: { companyId: string; ok: boolean }[] = [];
  for (const e of fila) {
    const r = await lerNotasDoOmie(e.tenantId, e.companyId, "madrugada", { agora });
    lidas.push({ companyId: e.companyId, ok: r.ok });
  }
  return { foraDoHorario: false, lidas };
}

// ─── O que a tela e o relatório leem ────────────────────────────────────────

const numeroOuNulo = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));
const chaveDaData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** As parcelas gravadas no JSON, lidas sem confiar no formato. */
function lerParcelas(json: unknown): ParcelaDoRecebimento[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      vencimento: typeof p.vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.vencimento) ? p.vencimento : null,
      centavos: typeof p.centavos === "number" && Number.isFinite(p.centavos) ? Math.round(p.centavos) : null,
    }));
}

async function situacaoDaLeitura(tenantId: string, companyId: string, agora: Date): Promise<SituacaoDaLeituraDasNotas | null> {
  const l = await getPrisma().omieGoodsReceiptRead.findFirst({ where: { tenantId, companyId } });
  if (!l) return null;
  return {
    lendo: l.status === "lendo" && !!l.startedAt && agora.getTime() - l.startedAt.getTime() < LEITURA_PRESA_MS,
    comecouEm: l.startedAt,
    lidaEm: l.lastSuccessAt,
    terminouEm: l.finishedAt,
    erro: l.status === "erro" ? l.error : null,
    cortada: l.truncated,
    gatilho: (["tela", "botao", "madrugada"].includes(l.trigger) ? l.trigger : "tela") as Gatilho,
  };
}

type FiltroDasNotas = { emissaoDe?: string; emissaoAte?: string; situacao?: string };

/** Os recebimentos do espelho, com os itens. Só o banco — o Omie não é chamado aqui. */
export async function recebimentosDoEspelho(tenantId: string, companyId: string, filtro: FiltroDasNotas = {}): Promise<(Recebimento & { semItens: boolean })[]> {
  const notas = await getPrisma().omieGoodsReceipt.findMany({
    where: {
      tenantId,
      companyId,
      ...(filtro.situacao ? { status: filtro.situacao } : {}),
      ...(filtro.emissaoDe || filtro.emissaoAte
        ? { issueDate: { ...(filtro.emissaoDe ? { gte: dataDoBanco(filtro.emissaoDe)! } : {}), ...(filtro.emissaoAte ? { lte: dataDoBanco(filtro.emissaoAte)! } : {}) } }
        : {}),
    },
    include: { items: { orderBy: { sequence: "asc" } } },
  });
  return notas.map((n) => ({
    id: n.omieReceiptId,
    etapa: n.stage,
    situacao: lerSituacaoGravada(n.status),
    fornecedorId: n.omieSupplierId,
    fornecedor: n.supplierName,
    documento: n.supplierDocument,
    chave: n.accessKey,
    numero: n.number,
    serie: n.series,
    modelo: n.model,
    emissao: chaveDaData(n.issueDate),
    valor: numeroOuNulo(n.totalAmount),
    totalDosProdutos: numeroOuNulo(n.productsAmount),
    natureza: n.operationNature,
    categoria: n.categoryCode,
    registro: chaveDaData(n.registerDate),
    incluidaEm: chaveDaData(n.includedDate),
    recebidaEm: chaveDaData(n.receivedDate),
    parcelas: lerParcelas(n.installments),
    itensVieram: !n.itemsMissing,
    semItens: n.itemsMissing,
    itens: n.items.map((i) => ({
      id: i.omieItemId,
      sequencia: i.sequence,
      produtoId: i.omieProductId,
      codigo: i.productCode,
      descricao: i.productDescription,
      ncm: i.ncm,
      cfop: i.cfop,
      cfopDeEntrada: i.entryCfop,
      unidade: i.unit,
      quantidade: numeroOuNulo(i.quantity),
      precoUnitario: numeroOuNulo(i.unitPrice),
      valor: numeroOuNulo(i.totalAmount),
      categoria: i.categoryCode,
      pedidoId: i.omiePurchaseOrderId,
      pedidoNumero: i.purchaseOrderNumber,
      ignorado: i.ignored,
    })),
  }));
}

/** Os nomes das categorias da empresa trazidas do Omie, pelo código ("2.01.03" → "Compra de matéria-prima"). */
export async function nomesDasCategorias(tenantId: string, companyId: string): Promise<Map<string, string>> {
  const linhas = await getPrisma().financeCategory.findMany({
    where: { tenantId, companyId, omieCode: { not: null } },
    select: { omieCode: true, name: true },
  });
  return new Map(linhas.map((c) => [c.omieCode!, c.name]));
}

/**
 * As notas do acervo do Fiscal com as chaves dadas, e quantas contas a pagar o
 * Connect lançou por cada uma (sem `omieTitleId`, fora as canceladas) — a
 * base do aviso de conta em dobro.
 */
export async function notasNoAcervo(tenantId: string, companyId: string, chaves: readonly string[]): Promise<Map<string, NotaNoAcervo>> {
  const prisma = getPrisma();
  const saida = new Map<string, NotaNoAcervo>();
  const unicas = [...new Set(chaves)];
  for (let i = 0; i < unicas.length; i += LOTE) {
    const docs = await prisma.fiscalDocument.findMany({
      where: { tenantId, companyId, accessKey: { in: unicas.slice(i, i + LOTE) } },
      select: {
        id: true,
        accessKey: true,
        _count: { select: { financeEntries: { where: { omieTitleId: null, status: { not: "CANCELADO" } } } } },
      },
    });
    for (const d of docs) {
      if (!d.accessKey) continue;
      const antes = saida.get(d.accessKey);
      saida.set(d.accessKey, { documentoId: antes?.documentoId ?? d.id, contasDoConnect: (antes?.contasDoConnect ?? 0) + d._count.financeEntries });
    }
  }
  return saida;
}

export type EspelhoDasNotas = {
  /** `null`: a empresa nunca foi lida. */
  leitura: SituacaoDaLeituraDasNotas | null;
  recebimentos: (Recebimento & { semItens: boolean })[];
  acervo: Map<string, NotaNoAcervo>;
  empresaLidaDoOmie: boolean;
  /** Os pedidos de compra em aberto lidos: o `nCodPed` → o número da tela. */
  pedidosEmAberto: Map<string, string>;
  categorias: Map<string, string>;
};

/** O espelho da empresa para a tela das Notas a receber. Só o banco. */
export async function espelhoDasNotas(tenantId: string, companyId: string, agora = new Date()): Promise<EspelhoDasNotas> {
  const prisma = getPrisma();
  const [leitura, recebimentos, lidaDoOmie, pedidos, categorias] = await Promise.all([
    situacaoDaLeitura(tenantId, companyId, agora),
    recebimentosDoEspelho(tenantId, companyId),
    empresaLidaDoOmie(tenantId, companyId),
    prisma.purchaseOrder.findMany({ where: { tenantId, companyId }, select: { omieOrderId: true, number: true } }),
    nomesDasCategorias(tenantId, companyId),
  ]);
  // O aviso de dobro só vale para a nota a conferir ou concluída.
  const chaves = recebimentos.filter((r) => r.chave && (r.situacao === "a-conferir" || r.situacao === "concluido")).map((r) => r.chave!);
  return {
    leitura,
    recebimentos,
    acervo: lidaDoOmie && chaves.length > 0 ? await notasNoAcervo(tenantId, companyId, chaves) : new Map(),
    empresaLidaDoOmie: lidaDoOmie,
    pedidosEmAberto: new Map(pedidos.map((p) => [p.omieOrderId, p.number])),
    categorias,
  };
}

export type ComprasDoRelatorio = {
  leitura: SituacaoDaLeituraDasNotas | null;
  /** As notas concluídas (recebidas) emitidas no período, com os itens. */
  concluidas: Recebimento[];
  /** As notas emitidas no período que ainda estão a conferir (ficam fora do relatório). */
  aConferir: number;
  categorias: Map<string, string>;
};

export type NotasDeCompraDoRelatorio = {
  leitura: SituacaoDaLeituraDasNotas | null;
  /** As notas emitidas no período, de toda situação, com os itens. */
  notas: Recebimento[];
  categorias: Map<string, string>;
};

/**
 * As notas de entrada de `deKey` a `ateKey` (dias "AAAA-MM-DD", pela emissão),
 * de toda situação, para o relatório Notas de compra (09/12/2026, MEL-1291).
 * Só o banco.
 */
export async function notasDeCompraDoRelatorio(tenantId: string, companyId: string, deKey: string, ateKey: string, agora = new Date()): Promise<NotasDeCompraDoRelatorio> {
  const [leitura, notas, categorias] = await Promise.all([
    situacaoDaLeitura(tenantId, companyId, agora),
    recebimentosDoEspelho(tenantId, companyId, { emissaoDe: deKey, emissaoAte: ateKey }),
    nomesDasCategorias(tenantId, companyId),
  ]);
  return { leitura, notas, categorias };
}

/** As compras de `deKey` a `ateKey` (dias "AAAA-MM-DD", pela emissão), para o relatório. Só o banco. */
export async function comprasDoRelatorio(tenantId: string, companyId: string, deKey: string, ateKey: string, agora = new Date()): Promise<ComprasDoRelatorio> {
  const [leitura, concluidas, aConferir, categorias] = await Promise.all([
    situacaoDaLeitura(tenantId, companyId, agora),
    recebimentosDoEspelho(tenantId, companyId, { emissaoDe: deKey, emissaoAte: ateKey, situacao: "concluido" }),
    getPrisma().omieGoodsReceipt.count({ where: { tenantId, companyId, status: "a-conferir", issueDate: { gte: dataDoBanco(deKey)!, lte: dataDoBanco(ateKey)! } } }),
    nomesDasCategorias(tenantId, companyId),
  ]);
  return { leitura, concluidas, aConferir, categorias };
}
