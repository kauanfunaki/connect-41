// A fila de eventos do eSocial do DP página a página (18/12/2026, MEL-1480,
// lote 1 da paginação do DP). Antes a tela lia os 300 eventos mais recentes da
// empresa e filtrava o tipo, a pessoa e a situação na memória: o evento mais
// antigo que os 300 não aparecia nem filtrando, e a tela trazia as 300 linhas.
// Agora os filtros vão ao `where`, o banco conta (o total, os cartões e as
// opções do Filtros) e só a página vem.

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { GRUPO_DO_EVENTO, type TipoDeEvento } from "./leiaute";

/** Eventos por página na fila. */
export const EVENTOS_POR_PAGINA = 50;

/** Quantos eventos recentes dão os avisos "para conferir" (o teto de antes da fila paginada). */
const RECENTES_DOS_AVISOS = 300;

export type FiltrosDaFila = {
  tipo?: string | null;
  personId?: string | null;
  /** As situações do cartão escolhido na faixa; null é todas. */
  situacoes?: readonly string[] | null;
};

/** O `where` dos eventos da empresa com o tipo e a pessoa (o Filtros) e, se pedido, as situações (o cartão). */
export function ondeDaFila(tenantId: string, companyId: string, f: FiltrosDaFila, comSituacao = true): Prisma.Dp2EventoEsocialWhereInput {
  return {
    tenantId,
    companyId,
    ...(f.tipo ? { tipo: f.tipo } : {}),
    ...(f.personId ? { personId: f.personId } : {}),
    ...(comSituacao && f.situacoes ? { situacao: { in: [...f.situacoes] } } : {}),
  };
}

const CAMPOS_DA_LINHA = {
  id: true,
  tipo: true,
  referencia: true,
  situacao: true,
  pendencias: true,
  createdAt: true,
  personId: true,
  recibo: true,
  alvoId: true,
  retorno: true,
  enviadoEm: true,
  person: { select: { name: true } },
} as const;

/**
 * A página da fila e o que a tela conta em volta dela:
 * - `porSituacao`: os eventos de cada situação com o tipo e a pessoa do Filtros (os cartões da faixa);
 * - `porTipo` e `porPessoa`: as opções do Filtros, da empresa inteira;
 * - `alvos`: o nome dos eventos que as linhas da página retificam, excluem ou reabrem,
 *   mesmo quando o alvo está em outra página.
 */
export async function filaDoEsocial(tenantId: string, companyId: string, f: FiltrosDaFila, paginaPedida: number, porPagina = EVENTOS_POR_PAGINA) {
  const prisma = getPrisma();
  const where = ondeDaFila(tenantId, companyId, f);
  const [total, porSituacao, porTipo, porPessoa] = await Promise.all([
    prisma.dp2EventoEsocial.count({ where }),
    prisma.dp2EventoEsocial.groupBy({ by: ["situacao"], where: ondeDaFila(tenantId, companyId, f, false), _count: { _all: true } }),
    prisma.dp2EventoEsocial.groupBy({ by: ["tipo"], where: { tenantId, companyId }, _count: { _all: true } }),
    prisma.dp2EventoEsocial.groupBy({ by: ["personId"], where: { tenantId, companyId, personId: { not: null } }, _count: { _all: true } }),
  ]);
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginaPedida, paginas);
  const idsDasPessoas = porPessoa.map((p) => p.personId).filter((id): id is string => !!id);
  if (f.personId && !idsDasPessoas.includes(f.personId)) idsDasPessoas.push(f.personId);
  const [linhas, nomes] = await Promise.all([
    total === 0
      ? Promise.resolve([])
      : prisma.dp2EventoEsocial.findMany({ where, select: CAMPOS_DA_LINHA, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (pagina - 1) * porPagina, take: porPagina }),
    idsDasPessoas.length === 0 ? Promise.resolve([]) : prisma.person.findMany({ where: { tenantId, id: { in: idsDasPessoas } }, select: { id: true, name: true } }),
  ]);
  const idsDosAlvos = [...new Set(linhas.map((e) => e.alvoId).filter((id): id is string => !!id))];
  const alvos = idsDosAlvos.length
    ? await prisma.dp2EventoEsocial.findMany({ where: { tenantId, companyId, id: { in: idsDosAlvos } }, select: { id: true, tipo: true, referencia: true, person: { select: { name: true } } } })
    : [];
  const nomeDe = new Map(nomes.map((p) => [p.id, p.name]));
  const nDaPessoa = new Map(porPessoa.map((p) => [p.personId, p._count._all]));
  return {
    linhas,
    pagina,
    paginas,
    total,
    porSituacao: new Map(porSituacao.map((s) => [s.situacao, s._count._all])),
    porTipo: new Map(porTipo.map((t) => [t.tipo, t._count._all])),
    porPessoa: new Map(idsDasPessoas.filter((id) => nomeDe.has(id)).map((id) => [id, { nome: nomeDe.get(id)!, n: nDaPessoa.get(id) ?? 0 }])),
    alvos,
  };
}

/**
 * O resto da tela, sem ler a fila: o total de eventos da empresa (a aba), os
 * prontos por grupo (o envio), se o S-1000 já foi aceito, e as pendências —
 * o que bloqueia de todo evento com pendência, o que é para conferir dos
 * eventos recentes (como antes).
 */
export async function resumoDoEsocial(tenantId: string, companyId: string) {
  const prisma = getPrisma();
  const daEmpresa = { tenantId, companyId };
  const [total, prontosPorTipo, s1000, comPendencia, recentes] = await Promise.all([
    prisma.dp2EventoEsocial.count({ where: daEmpresa }),
    prisma.dp2EventoEsocial.groupBy({ by: ["tipo"], where: { ...daEmpresa, situacao: "PRONTO" }, _count: { _all: true } }),
    prisma.dp2EventoEsocial.count({ where: { ...daEmpresa, tipo: "S-1000", situacao: { in: ["ACEITO", "RETIFICADO"] } } }),
    prisma.dp2EventoEsocial.findMany({ where: { ...daEmpresa, situacao: "PENDENCIA" }, select: { pendencias: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.dp2EventoEsocial.findMany({ where: daEmpresa, select: { pendencias: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: RECENTES_DOS_AVISOS }),
  ]);
  const prontos = { "1": 0, "2": 0, "3": 0 } as Record<"1" | "2" | "3", number>;
  for (const t of prontosPorTipo) {
    const g = GRUPO_DO_EVENTO[t.tipo as TipoDeEvento] as "1" | "2" | "3" | undefined;
    if (g) prontos[g] += t._count._all;
  }
  return { total, prontos, s1000Aceito: s1000 > 0, comPendencia, recentes };
}

/** A situação do S-2200/S-2300 mais recente de cada pessoa (a coluna "Início no eSocial" da aba Gerar). */
export async function admissoesNoEsocial(tenantId: string, companyId: string, personIds: string[]): Promise<Map<string, string>> {
  const de = new Map<string, string>();
  if (personIds.length === 0) return de;
  const eventos = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, companyId, tipo: { in: ["S-2200", "S-2300"] }, personId: { in: personIds } },
    select: { personId: true, situacao: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  for (const e of eventos) if (e.personId && !de.has(e.personId)) de.set(e.personId, e.situacao);
  return de;
}
