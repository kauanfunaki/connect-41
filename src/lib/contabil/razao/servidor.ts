// O lado servidor do plano único e do razão próprio (18/12/2026, MEL-894 e
// FUN-893). O plano, os históricos e os lançamentos padrão moram na empresa
// base (a matriz, como o de-para do /sped-contabil); os lotes, na empresa
// lançada. As regras puras estão em `plano.ts` e `partidas.ts`.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { somarMeses } from "@/lib/financeiro/periodo";
import type { ContaLida } from "@/lib/contabil/plano";
import { cargaDoPlano, compararClassificacao, type CargaDoPlano, type Natureza } from "./plano";
import {
  contrapartidaNoLote, exportacaoParaADominio, razaoDaConta, saldosDoPeriodo,
  type ExportacaoDoRazao, type LinhaDoRazao, type SaldoDaConta,
} from "./partidas";
import { partidasDoPadrao } from "./esquemas";
import { codigoDaFilial } from "../historicos";
import type { ContaNaTela, HistoricoNaTela, LoteNaTela, PadraoNaTela } from "./tipos";

export const dataKeyDe = (d: Date) => d.toISOString().slice(0, 10);
export const dataDoKey = (key: string) => new Date(`${key}T00:00:00.000Z`);
export const valorDeCentavos = (centavos: number) => (centavos / 100).toFixed(2);

/** O mês [início, fim) em datas UTC, como o @db.Date volta do banco. */
export function intervaloDoMes(mes: string): { inicio: Date; fim: Date } {
  return { inicio: dataDoKey(`${mes}-01`), fim: dataDoKey(`${somarMeses(mes, 1)}-01`) };
}

/** O plano único da empresa base, em ordem de classificação. */
export async function planoDaEmpresa(tenantId: string, baseId: string): Promise<{ mascara: string | null; importadoEm: Date | null; planoReferencial: string | null; contas: ContaNaTela[] }> {
  const prisma = getPrisma();
  const [plano, contas] = await Promise.all([
    prisma.contabilPlano.findUnique({ where: { companyId: baseId }, select: { tenantId: true, mascara: true, importadoEm: true, planoReferencial: true } }),
    prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: baseId } }),
  ]);
  const doTenant = plano && plano.tenantId === tenantId ? plano : null;
  return {
    mascara: doTenant?.mascara ?? null,
    importadoEm: doTenant?.importadoEm ?? null,
    planoReferencial: doTenant?.planoReferencial ?? null,
    contas: contas
      .map((c) => ({
        id: c.id, classificacao: c.classificacao, descricao: c.descricao, analitica: c.analitica, ativa: c.ativa,
        situacaoDesde: c.situacaoDesde ? dataKeyDe(c.situacaoDesde) : null, reduzido: c.reduzido, natureza: c.natureza as Natureza, nivel: c.nivel,
        referencial: c.referencial,
      }))
      .sort((a, b) => compararClassificacao(a.classificacao, b.classificacao)),
  };
}

/** O regime da empresa base e quantas analíticas com lançamento estão sem conta referencial (FUN-897). */
export async function resumoDoReferencial(tenantId: string, baseId: string): Promise<{ regime: string | null; semReferencialComMovimento: number }> {
  const prisma = getPrisma();
  const [empresa, semReferencialComMovimento] = await Promise.all([
    prisma.company.findFirst({ where: { id: baseId, tenantId }, select: { taxRegimeKind: true } }),
    prisma.contabilPlanoConta.count({ where: { tenantId, companyId: baseId, analitica: true, referencial: null, partidas: { some: {} } } }),
  ]);
  return { regime: empresa?.taxRegimeKind ?? null, semReferencialComMovimento };
}

/**
 * As contas que o de-para do /sped-contabil enxerga: as do plano único com
 * código reduzido, e, enquanto a empresa não tem plano único, as do plano
 * antigo do de-para (ContabilConta). É a leitura com fallback da fatia 1.
 */
export async function contasDoDePara(tenantId: string, baseId: string): Promise<{ reduzido: string; classificacao: string; nome: string; analitica: boolean }[]> {
  const prisma = getPrisma();
  const unico = await prisma.contabilPlanoConta.findMany({
    where: { tenantId, companyId: baseId, reduzido: { not: null } },
    select: { reduzido: true, classificacao: true, descricao: true, analitica: true },
  });
  if (unico.length) {
    return unico
      .map((c) => ({ reduzido: c.reduzido!, classificacao: c.classificacao, nome: c.descricao, analitica: c.analitica }))
      .sort((a, b) => (a.classificacao < b.classificacao ? -1 : a.classificacao > b.classificacao ? 1 : 0));
  }
  return prisma.contabilConta.findMany({ where: { tenantId, companyId: baseId }, select: { reduzido: true, classificacao: true, nome: true, analitica: true }, orderBy: { classificacao: "asc" } });
}

export type ResultadoDaCarga = Omit<CargaDoPlano, "contas"> & { criadas: number; atualizadas: number; total: number };

/**
 * Carrega o plano exportado da Domínio no plano único e no plano do de-para
 * (ContabilConta), que as telas do DP e dos pagamentos ainda leem. No plano
 * único é upsert pela classificação: a conta que já existe mantém a natureza
 * e a situação (a pessoa pode ter corrigido), e a que não veio no arquivo fica
 * (o razão aponta para ela). Sem máscara gravada, grava a deduzida.
 */
export async function importarPlanoDaDominio(tenantId: string, baseId: string, userId: string, lidas: readonly ContaLida[]): Promise<ResultadoDaCarga> {
  const prisma = getPrisma();
  const plano = await prisma.contabilPlano.findFirst({ where: { tenantId, companyId: baseId }, select: { mascara: true } });
  const carga = cargaDoPlano(lidas, plano?.mascara);
  const existentes = new Map((await prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: baseId }, select: { id: true, classificacao: true } })).map((c) => [c.classificacao, c.id]));
  const novas = carga.contas.filter((c) => !existentes.has(c.classificacao));
  const atualizar = carga.contas.filter((c) => existentes.has(c.classificacao));
  const agora = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.contabilConta.deleteMany({ where: { tenantId, companyId: baseId } });
    await tx.contabilConta.createMany({ data: lidas.map((c) => ({ tenantId, companyId: baseId, reduzido: c.reduzido, classificacao: c.classificacao, nome: c.nome, analitica: c.analitica })), skipDuplicates: true });
    await tx.contabilModelo.upsert({
      where: { companyId: baseId },
      create: { tenantId, companyId: baseId, planoCarregadoEm: agora, updatedById: userId },
      update: { planoCarregadoEm: agora, updatedById: userId },
    });
    await tx.contabilPlano.upsert({
      where: { companyId: baseId },
      create: { tenantId, companyId: baseId, mascara: carga.mascara, importadoEm: agora, updatedById: userId },
      update: { importadoEm: agora, updatedById: userId },
    });
    // O reduzido muda de dono entre cargas: solta os de quem vai receber outro antes de gravar.
    if (atualizar.length) await tx.contabilPlanoConta.updateMany({ where: { tenantId, companyId: baseId, classificacao: { in: atualizar.map((c) => c.classificacao) } }, data: { reduzido: null } });
    for (const c of atualizar) {
      await tx.contabilPlanoConta.update({ where: { id: existentes.get(c.classificacao)! }, data: { reduzido: c.reduzido, descricao: c.descricao, analitica: c.analitica, nivel: c.nivel } });
    }
    if (novas.length) await tx.contabilPlanoConta.createMany({ data: novas.map((c) => ({ tenantId, companyId: baseId, ...c })) });
  }, { timeout: 60_000 });
  return { mascara: carga.mascara, recusadas: carga.recusadas, reduzidosRepetidos: carga.reduzidosRepetidos, criadas: novas.length, atualizadas: atualizar.length, total: carga.contas.length };
}

// ─── Lotes ──────────────────────────────────────────────────────────────────

/** Os históricos e os lançamentos padrão da empresa base. */
export async function cadastrosDoRazao(tenantId: string, baseId: string): Promise<{ historicos: HistoricoNaTela[]; padroes: PadraoNaTela[] }> {
  const prisma = getPrisma();
  const [historicos, padroes] = await Promise.all([
    prisma.contabilHistoricoPadrao.findMany({ where: { tenantId, companyId: baseId }, orderBy: { codigo: "asc" }, select: { id: true, codigo: true, texto: true } }),
    prisma.contabilLancamentoPadrao.findMany({ where: { tenantId, companyId: baseId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, partidas: true } }),
  ]);
  return { historicos, padroes: padroes.map((p) => ({ id: p.id, nome: p.nome, partidas: partidasDoPadrao(p.partidas) })) };
}

/** Os lotes da empresa no mês, com as partidas e as contas. */
export async function lotesDoMes(tenantId: string, companyId: string, mes: string): Promise<LoteNaTela[]> {
  const { inicio, fim } = intervaloDoMes(mes);
  return lotesDoIntervalo(tenantId, companyId, inicio, fim);
}

/** Os lotes da empresa em [início, fim), com as partidas e as contas. */
export async function lotesDoIntervalo(tenantId: string, companyId: string, inicio: Date, fim: Date): Promise<LoteNaTela[]> {
  const lotes = await getPrisma().contabilLote.findMany({
    where: { tenantId, companyId, data: { gte: inicio, lt: fim } },
    orderBy: [{ data: "asc" }, { numero: "asc" }],
    include: { partidas: { orderBy: { ordem: "asc" }, include: { conta: { select: { classificacao: true, descricao: true, reduzido: true } } } } },
  });
  return lotes.map((l) => {
    const partidas = l.partidas.map((p) => ({
      id: p.id, contaId: p.contaId, classificacao: p.conta.classificacao, descricao: p.conta.descricao, reduzido: p.conta.reduzido,
      natureza: p.natureza as Natureza, centavos: centavosDeDecimal(p.valor), historicoCodigo: p.historicoCodigo, historico: p.historico, centroCusto: p.centroCusto, filial: p.filial,
    }));
    const debitos = partidas.filter((p) => p.natureza === "D").reduce((s, p) => s + p.centavos, 0);
    const creditos = partidas.filter((p) => p.natureza === "C").reduce((s, p) => s + p.centavos, 0);
    return { id: l.id, numero: l.numero, dataKey: dataKeyDe(l.data), origem: l.origem, debitos, creditos, partidas };
  });
}

// ─── Razão e saldos ─────────────────────────────────────────────────────────

/** O saldo de cada conta antes de uma data (débitos menos créditos), só das contas com movimento. */
export async function saldosAntes(tenantId: string, companyId: string, antes: Date, contaId?: string): Promise<Map<string, number>> {
  const grupos = await getPrisma().contabilPartida.groupBy({
    by: ["contaId", "natureza"],
    where: { tenantId, data: { lt: antes }, lote: { companyId }, ...(contaId ? { contaId } : {}) },
    _sum: { valor: true },
  });
  const saldos = new Map<string, number>();
  for (const g of grupos) {
    const v = g._sum.valor ? centavosDeDecimal(g._sum.valor) : 0;
    saldos.set(g.contaId, (saldos.get(g.contaId) ?? 0) + (g.natureza === "D" ? v : -v));
  }
  return saldos;
}

export type RazaoDaConta = { saldoAnterior: number; linhas: LinhaDoRazao[]; debitos: number; creditos: number; saldoFinal: number };

/** O razão de uma conta no mês: saldo anterior, movimentos com a contrapartida e saldo corrido. */
export async function razaoNoMes(tenantId: string, companyId: string, contaId: string, mes: string): Promise<RazaoDaConta> {
  const { inicio, fim } = intervaloDoMes(mes);
  const [anteriores, partidas] = await Promise.all([
    saldosAntes(tenantId, companyId, inicio, contaId),
    getPrisma().contabilPartida.findMany({
      where: { tenantId, contaId, data: { gte: inicio, lt: fim }, lote: { companyId } },
      select: { natureza: true, valor: true, historico: true, data: true, loteId: true, lote: { select: { numero: true } } },
    }),
  ]);
  // As outras partidas dos mesmos lotes, para a contrapartida.
  const loteIds = [...new Set(partidas.map((p) => p.loteId))];
  const doLote = loteIds.length ? await getPrisma().contabilPartida.findMany({ where: { tenantId, loteId: { in: loteIds } }, select: { loteId: true, contaId: true, natureza: true, conta: { select: { classificacao: true } } } }) : [];
  const porLote = new Map<string, { natureza: Natureza; conta: string }[]>();
  for (const p of doLote) {
    const lista = porLote.get(p.loteId) ?? [];
    lista.push({ natureza: p.natureza as Natureza, conta: p.conta.classificacao });
    porLote.set(p.loteId, lista);
  }
  const saldoAnterior = anteriores.get(contaId) ?? 0;
  const r = razaoDaConta(saldoAnterior, partidas.map((p) => ({
    loteNumero: p.lote.numero, dataKey: dataKeyDe(p.data), natureza: p.natureza as Natureza, centavos: centavosDeDecimal(p.valor), historico: p.historico,
    contrapartida: contrapartidaNoLote(p.natureza as Natureza, porLote.get(p.loteId) ?? []),
  })));
  return { saldoAnterior, ...r };
}

/** O saldo de cada conta com movimento até o fim do mês: anterior, débitos e créditos do mês e final. */
export async function saldosNoMes(tenantId: string, companyId: string, mes: string): Promise<SaldoDaConta[]> {
  const { inicio, fim } = intervaloDoMes(mes);
  return saldosNoIntervalo(tenantId, companyId, inicio, fim);
}

/** O saldo de cada conta com movimento até o fim do intervalo [início, fim). */
export async function saldosNoIntervalo(tenantId: string, companyId: string, inicio: Date, fim: Date): Promise<SaldoDaConta[]> {
  const [anteriores, doMes] = await Promise.all([
    saldosAntes(tenantId, companyId, inicio),
    getPrisma().contabilPartida.groupBy({ by: ["contaId", "natureza"], where: { tenantId, data: { gte: inicio, lt: fim }, lote: { companyId } }, _sum: { valor: true } }),
  ]);
  return saldosDoPeriodo(anteriores, doMes.map((g) => ({ contaId: g.contaId, natureza: g.natureza as Natureza, centavos: g._sum.valor ? centavosDeDecimal(g._sum.valor) : 0 })));
}

/** Os lotes do mês no leiaute de importação da Domínio, com o aviso das contas sem reduzido. */
export async function exportacaoDoMes(tenantId: string, companyId: string, baseId: string, mes: string): Promise<ExportacaoDoRazao & { zeramentosFora: number; cmvFora: number }> {
  const [todos, modelo, empresa] = await Promise.all([
    lotesDoMes(tenantId, companyId, mes),
    getPrisma().contabilModelo.findFirst({ where: { tenantId, companyId: baseId }, select: { codigoFilial: true } }),
    getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { dominioBranchCode: true } }),
  ]);
  // O lote do zeramento (FUN-896) não vai: na Domínio o zeramento segue pelo utilitário dela, e mandar os dois dobraria.
  // O do CMV/CPV também não (FUN-896, mesma razão: a apuração da Domínio é pelo utilitário dela).
  const lotes = todos.filter((l) => l.origem !== "zeramento" && l.origem !== "cmv");
  const exportacao = exportacaoParaADominio(
    lotes.map((l) => ({ numero: l.numero, dataKey: l.dataKey, partidas: l.partidas.map((p) => ({ natureza: p.natureza, centavos: p.centavos, historico: p.historico, centroCusto: p.centroCusto, filial: p.filial, conta: { classificacao: p.classificacao, descricao: p.descricao, reduzido: p.reduzido } })) })),
    // O código da filial do cadastro da empresa (MIG-1085), com as contas fixas de reserva.
    codigoDaFilial(empresa?.dominioBranchCode, modelo?.codigoFilial).codigo,
  );
  return { ...exportacao, zeramentosFora: todos.filter((l) => l.origem === "zeramento").length, cmvFora: todos.filter((l) => l.origem === "cmv").length };
}
