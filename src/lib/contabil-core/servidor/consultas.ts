import "server-only";

// Leituras das telas do Contábil Core (Fase 2, 09/11/2026): extrato e registros (o razão gerado).
// Ordem do extrato como a do original (`extrato/ordenacao.py`): dia, lote (o arquivo que chegou
// primeiro), posição da linha no arquivo e id — a tela e o arquivo exportado saem na mesma ordem.

import { getPrisma } from "@/lib/prisma";
import { empresaDoTenant, limitesDoMes, ondeDaTransacao } from "./base";
import type { FiltroDaTransacao } from "../filtroDaTransacao";
import { lerPagina } from "../tela";

export const POR_PAGINA = 100;

/** As quantidades por página que a aba Extrato oferece (o seletor do original). */
export const TAMANHOS_DE_PAGINA_DO_EXTRATO = [50, 100, 200, 500] as const;

export type FiltroDoExtrato = {
  agenciaId?: string | null;
  mes?: string | null;
  status?: string | null;
  busca?: string | null;
  pagina?: number;
  /** D/C, período e faixa de valor (01/12/2026). */
  recorte?: FiltroDaTransacao;
  porPagina?: number;
};

export async function listarExtrato(tenantId: string, empresaId: string, f: FiltroDoExtrato) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return { itens: [], total: 0, porPagina: POR_PAGINA, pagina: 1 };
  const daTransacao = ondeDaTransacao(f.mes, f.recorte);
  if (!daTransacao) return { itens: [], total: 0, porPagina: POR_PAGINA, pagina: 1 };
  const where = {
    tenantId, empresaId, deletedAt: null,
    ...daTransacao,
    ...(f.agenciaId ? { agenciaId: f.agenciaId } : {}),
    ...(f.status && ["pendente", "processada", "erro"].includes(f.status) ? { status: f.status } : {}),
    ...(f.busca?.trim() ? { historico: { contains: f.busca.trim() } } : {}),
  };
  const prisma = getPrisma();
  const porPagina = (TAMANHOS_DE_PAGINA_DO_EXTRATO as readonly number[]).includes(f.porPagina ?? 0) ? f.porPagina! : POR_PAGINA;
  // Página além do fim (link antigo, filtro que encolheu a lista) cai na última com linhas (09/12/2026), como as
  // abas que já usavam `lerPagina`; antes a tela dizia "Nenhuma transação" com o total ainda no rodapé.
  const { itens, total, pagina } = await lerPagina(
    f.pagina ?? 1,
    porPagina,
    () => prisma.coreTransacao.count({ where }),
    (skip, take) => prisma.coreTransacao.findMany({
      where,
      select: {
        id: true, data: true, historico: true, dc: true, valor: true, saldoApos: true, status: true, autoRecusadoEm: true,
        agencia: { select: { bancoSigla: true, agencia: true, numero: true, digito: true } },
        importacao: { select: { createdAt: true } },
      },
      // Transação sem lote vem primeiro no dia (o `nullsfirst` do original): no MySQL o nulo já vem antes em ordem crescente.
      orderBy: [{ data: "asc" }, { importacao: { createdAt: "asc" } }, { ordem: { sort: "asc", nulls: "last" } }, { id: "asc" }],
      skip,
      take,
    }),
  );
  return { itens, total, porPagina, pagina };
}

/** O mês ("AAAA-MM") do último lançamento vivo: a competência que a exportação sugere. */
export async function ultimoMesComLancamento(tenantId: string, empresaId: string): Promise<string | null> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return null;
  const r = await getPrisma().coreRegistro.findFirst({ where: { tenantId, empresaId, deletedAt: null }, orderBy: { dataLancamento: "desc" }, select: { dataLancamento: true } });
  return r ? r.dataLancamento.toISOString().slice(0, 7) : null;
}

export async function listarRegistros(tenantId: string, empresaId: string, f: { mes?: string | null; agenciaId?: string | null; pagina?: number }) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return { itens: [], total: 0, pagina: 1 };
  const periodo = f.mes ? limitesDoMes(f.mes) : null;
  const where = {
    tenantId, empresaId, deletedAt: null,
    ...(f.agenciaId ? { agenciaId: f.agenciaId } : {}),
    ...(periodo ? { dataLancamento: { gte: periodo.inicio, lte: new Date(periodo.fim.getTime() + 86_399_999) } } : {}),
  };
  const prisma = getPrisma();
  const { itens, total, pagina } = await lerPagina(
    f.pagina ?? 1,
    POR_PAGINA,
    () => prisma.coreRegistro.count({ where }),
    (skip, take) => prisma.coreRegistro.findMany({
      where,
      select: {
        id: true, lancamentoId: true, transacaoId: true, dataLancamento: true, dc: true, valor: true, historico: true, historicoExtrato: true, tipoRegra: true,
        conta: { select: { codigo: true, descricao: true, contaNumero: true } },
      },
      orderBy: [{ dataLancamento: "asc" }, { lancamentoId: "asc" }, { dc: "desc" }],
      skip,
      take,
    }),
  );
  return { itens, total, pagina };
}
