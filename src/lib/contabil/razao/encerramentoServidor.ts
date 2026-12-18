// O lado servidor do encerramento do razão próprio (18/12/2026, FUN-896): os
// meses fechados e os saldos para o zeramento. As regras estão em
// `encerramento.ts`.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { dataDoKey } from "./servidor";
import type { Natureza } from "./plano";
import type { SaldoParaZerar } from "./encerramento";

/** Os meses fechados da empresa entre os pedidos (ou todos, sem pedido). */
export async function mesesFechados(tenantId: string, companyId: string, competencias?: readonly string[]): Promise<Set<string>> {
  const linhas = await getPrisma().contabilPeriodoFechado.findMany({
    where: { tenantId, companyId, ...(competencias ? { competencia: { in: [...new Set(competencias)] } } : {}) },
    select: { competencia: true },
  });
  return new Set(linhas.map((l) => l.competencia));
}

/** Os meses fechados de um ano, com quem fechou e quando. */
export async function fechamentosDoAno(tenantId: string, companyId: string, ano: number) {
  const linhas = await getPrisma().contabilPeriodoFechado.findMany({
    where: { tenantId, companyId, competencia: { startsWith: `${ano}-` } },
    select: { competencia: true, createdAt: true, fechadoPorId: true },
  });
  const ids = [...new Set(linhas.map((l) => l.fechadoPorId).filter((id): id is string => !!id))];
  const nomes = new Map((ids.length ? await getPrisma().user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
  return new Map(linhas.map((l) => [l.competencia, { em: l.createdAt, por: l.fechadoPorId ? nomes.get(l.fechadoPorId) ?? null : null }]));
}

/** O saldo (D − C) de cada conta da empresa com lançamento até a data, inclusive, com os dados da conta. */
export async function saldosParaZerar(tenantId: string, companyId: string, baseId: string, dataKey: string): Promise<SaldoParaZerar[]> {
  const ate = dataDoKey(dataKey);
  ate.setUTCDate(ate.getUTCDate() + 1);
  const prisma = getPrisma();
  const grupos = await prisma.contabilPartida.groupBy({ by: ["contaId", "natureza"], where: { tenantId, data: { lt: ate }, lote: { companyId } }, _sum: { valor: true } });
  const saldos = new Map<string, number>();
  for (const g of grupos) {
    const v = g._sum.valor ? centavosDeDecimal(g._sum.valor) : 0;
    saldos.set(g.contaId, (saldos.get(g.contaId) ?? 0) + ((g.natureza as Natureza) === "D" ? v : -v));
  }
  if (!saldos.size) return [];
  const contas = await prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: baseId, id: { in: [...saldos.keys()] } }, select: { id: true, classificacao: true, descricao: true, analitica: true } });
  return contas.map((c) => ({ contaId: c.id, classificacao: c.classificacao, descricao: c.descricao, analitica: c.analitica, saldo: saldos.get(c.id) ?? 0 }));
}
