// As férias, o 13º e o FGTS de antes do DP, lidos do banco (17/12/2026,
// FUN-1274). As regras estão em historicoAnterior.ts. Só o conferido na
// Implantação entra nos cálculos.
//
// Antes da migration 20261217130000_dp2_saldo_inicial_e_reintegracao, as
// tabelas não existem (P2021): as leituras daqui contam como nada informado,
// para Férias, a folha e a Implantação não caírem por isso (BUG-1415).

import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { saldoDoFgtsNoDesligamento } from "./historicoAnterior";
import type { HistoricoDeFerias } from "./periodosDeFerias";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A leitura, ou `vazio` se a tabela ainda não existe (migration pendente). */
export async function semTabelaVazio<T>(leitura: Promise<T>, vazio: T): Promise<T> {
  try {
    return await leitura;
  } catch (err) {
    if (isPrismaMissingTableError(err)) return vazio;
    throw err;
  }
}

/** As férias de antes do DP de cada pessoa; `todas` inclui as que ainda não foram conferidas (a tela da Implantação). */
export async function historicoDeFerias(tenantId: string, personIds: readonly string[], todas = false): Promise<Map<string, HistoricoDeFerias>> {
  const porPessoa = new Map<string, HistoricoDeFerias>();
  if (personIds.length === 0) return porPessoa;
  const where = { tenantId, personId: { in: [...personIds] }, ...(todas ? {} : { conferidoEm: { not: null } }) };
  const [pessoas, periodos] = await Promise.all([
    semTabelaVazio(getPrisma().dp2SaldoInicialPessoa.findMany({ where: { ...where, feriasQuitadasAte: { not: null } }, select: { personId: true, feriasQuitadasAte: true } }), []),
    semTabelaVazio(getPrisma().dp2SaldoInicialFerias.findMany({ where, select: { personId: true, aquisitivoInicio: true, aquisitivoFim: true, diasGozados: true, diasAbonados: true, faltas: true }, orderBy: { aquisitivoInicio: "asc" } }), []),
  ]);
  for (const p of pessoas) porPessoa.set(p.personId, { quitadasAte: iso(p.feriasQuitadasAte!), periodos: [] });
  for (const p of periodos) {
    const h = porPessoa.get(p.personId) ?? { quitadasAte: null, periodos: [] };
    porPessoa.set(p.personId, { ...h, periodos: [...h.periodos, { inicio: iso(p.aquisitivoInicio), fim: iso(p.aquisitivoFim), dias: p.diasGozados + p.diasAbonados, faltas: p.faltas }] });
  }
  return porPessoa;
}

/** As faltas injustificadas do período que começa em `inicio`, lançadas antes do DP. */
export async function faltasDeAntes(tenantId: string, personId: string, inicio: string): Promise<number> {
  const p = await semTabelaVazio(getPrisma().dp2SaldoInicialFerias.findFirst({ where: { tenantId, personId, aquisitivoInicio: new Date(`${inicio}T00:00:00.000Z`), conferidoEm: { not: null } }, select: { faltas: true } }), null);
  return p?.faltas ?? 0;
}

/** O 13º adiantado no ano antes do DP, por pessoa. */
export async function decimoDeAntes(tenantId: string, personIds: readonly string[], ano: number): Promise<Map<string, number>> {
  if (personIds.length === 0) return new Map();
  const linhas = await semTabelaVazio(getPrisma().dp2SaldoInicialPessoa.findMany({ where: { tenantId, personId: { in: [...personIds] }, decimoAno: ano, decimoAdiantado: { gt: 0 }, conferidoEm: { not: null } }, select: { personId: true, decimoAdiantado: true } }), []);
  return new Map(linhas.map((l) => [l.personId, Number(l.decimoAdiantado)]));
}

/** O saldo do FGTS no desligamento, a partir do informado na Implantação; nulo sem ele. */
export async function saldoDoFgtsDeAntes(tenantId: string, personId: string, desligamento: string): Promise<{ valor: number; memoria: string } | null> {
  const l = await semTabelaVazio(getPrisma().dp2SaldoInicialPessoa.findFirst({ where: { tenantId, personId, saldoFgts: { not: null }, saldoFgtsEm: { not: null }, conferidoEm: { not: null } }, select: { saldoFgts: true, saldoFgtsEm: true } }), null);
  if (!l) return null;
  const calculos = await getPrisma().dp2Calculo.findMany({
    where: { tenantId, personId, competencia: { situacao: "FECHADA", ano: { gte: l.saldoFgtsEm!.getUTCFullYear() - 1 } } },
    select: { fgts: true, competencia: { select: { ano: true, mes: true } } },
  });
  return saldoDoFgtsNoDesligamento({ saldo: Number(l.saldoFgts), em: iso(l.saldoFgtsEm!) }, calculos.map((c) => ({ ...c.competencia, fgts: Number(c.fgts) })), desligamento);
}
