import "server-only";

// O que o NEO já decidiu (01/12/2026): as vistas Classificadas, Erros e Desfeitas da aba NEO, que o
// original tinha como abas da página NEO (`GET /neo/decisoes` e `GET /neo/desfeitas`,
// `domain/neo/consultas.py`), e as contagens que ele mostrava em cada uma.
//
// - Classificadas e Erros listam DECISÕES (o log): reclassificar deixa a decisão antiga para trás. Só a
//   mais recente da transação, com a transação classificada, é a "vigente" e oferece alterar e desfazer.
// - Desfeitas lista LANÇAMENTOS cancelados, um por lançamento (o par é a unidade), do mais recente.
// - Os recortes (conta bancária, competência, D/C, período, valor) valem sobre a transação, os mesmos da
//   fila (`ondeDaTransacao`). A busca procura no histórico do extrato e na descrição da regra.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { empresaDoTenant, ondeDaTransacao } from "./base";
import { lerPagina } from "../tela";
import type { FiltroDaTransacao } from "../filtroDaTransacao";

export const DECISOES_POR_PAGINA = 100;

export type FiltroDoHistorico = {
  agenciaId?: string | null;
  mes?: string | null;
  busca?: string | null;
  recorte?: FiltroDaTransacao;
  pagina?: number;
};

const VAZIO = { itens: [], total: 0, pagina: 1 };

function ondeDaDecisao(tenantId: string, empresaId: string, resultado: "associada" | "erro", f: FiltroDoHistorico): Prisma.CoreNeoDecisaoWhereInput | null {
  const daTransacao = ondeDaTransacao(f.mes, f.recorte);
  if (!daTransacao) return null;
  const busca = f.busca?.trim();
  return {
    tenantId,
    empresaId,
    resultado,
    transacao: { is: { deletedAt: null, ...daTransacao, ...(f.agenciaId ? { agenciaId: f.agenciaId } : {}) } },
    ...(busca ? { OR: [{ transacao: { is: { historico: { contains: busca } } } }, { regra: { is: { descricao: { contains: busca } } } }] } : {}),
  };
}

function ondeDasDesfeitas(tenantId: string, empresaId: string, f: FiltroDoHistorico): Prisma.CoreRegistroWhereInput | null {
  const daTransacao = ondeDaTransacao(f.mes, f.recorte);
  if (!daTransacao) return null;
  const busca = f.busca?.trim();
  return {
    tenantId,
    empresaId,
    canceladoEm: { not: null },
    transacao: { is: { ...daTransacao, ...(f.agenciaId ? { agenciaId: f.agenciaId } : {}), ...(busca ? { historico: { contains: busca } } : {}) } },
  };
}

/** As decisões `associada` ou `erro`, na ordem do extrato; a vigente traz `vigente: true`. */
export async function listarDecisoes(tenantId: string, empresaId: string, resultado: "associada" | "erro", f: FiltroDoHistorico) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return VAZIO;
  const where = ondeDaDecisao(tenantId, empresaId, resultado, f);
  if (!where) return VAZIO;
  const prisma = getPrisma();
  const pagina = await lerPagina(
    f.pagina ?? 1,
    DECISOES_POR_PAGINA,
    () => prisma.coreNeoDecisao.count({ where }),
    (skip, take) =>
      prisma.coreNeoDecisao.findMany({
        where,
        select: {
          id: true, estrategia: true, motivo: true, processadoEm: true, transacaoId: true, origemEvidencia: true,
          transacao: { select: { data: true, historico: true, dc: true, valor: true, status: true, agencia: { select: { bancoSigla: true, agencia: true, numero: true, digito: true } } } },
          regra: { select: { descricao: true, conta: { select: { codigo: true, descricao: true } } } },
          conta: { select: { codigo: true, descricao: true } },
          contraparte: { select: { razaoSocial: true, nomeFantasia: true } },
        },
        orderBy: [{ transacao: { data: "asc" } }, { transacao: { ordem: { sort: "asc", nulls: "last" } } }, { transacaoId: "asc" }, { processadoEm: "desc" }],
        skip,
        take,
      }),
  );
  // A vigente é a decisão mais recente da transação; a antiga é só histórico (o lançamento dela foi cancelado).
  const ids = [...new Set(pagina.itens.map((d) => d.transacaoId))];
  const ultimas = ids.length
    ? await prisma.coreNeoDecisao.groupBy({ by: ["transacaoId"], where: { tenantId, empresaId, transacaoId: { in: ids } }, _max: { processadoEm: true } })
    : [];
  const ultima = new Map(ultimas.map((u) => [u.transacaoId, u._max.processadoEm?.getTime() ?? 0]));
  const vigente = (d: (typeof pagina.itens)[number]) => ultima.get(d.transacaoId) === d.processadoEm.getTime() && d.transacao.status === "processada";
  // A composição vigente (09/12/2026): a coluna Conta mostrava "—"; agora "Composição (N lançamentos)". Cada
  // lançamento tem duas partidas vivas (a conta e o banco).
  const compostas = [...new Set(pagina.itens.filter((d) => !d.conta && !d.regra && d.motivo?.startsWith("Composição manual") && vigente(d)).map((d) => d.transacaoId))];
  const partidas = compostas.length
    ? await prisma.coreRegistro.groupBy({ by: ["transacaoId"], where: { tenantId, empresaId, transacaoId: { in: compostas }, deletedAt: null, canceladoEm: null }, _count: { _all: true } })
    : [];
  const lancamentos = new Map(partidas.map((p) => [p.transacaoId, Math.floor(p._count._all / 2)]));
  return {
    ...pagina,
    itens: pagina.itens.map((d) => ({
      ...d,
      vigente: vigente(d),
      contaAplicada: d.conta ?? d.regra?.conta ?? null,
      lancamentosDaComposicao: lancamentos.get(d.transacaoId) ?? null,
    })),
  };
}

/** Os lançamentos cancelados, um por lançamento, do cancelamento mais recente para o mais antigo. */
export async function listarDesfeitas(tenantId: string, empresaId: string, f: FiltroDoHistorico) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return VAZIO;
  const where = ondeDasDesfeitas(tenantId, empresaId, f);
  if (!where) return VAZIO;
  const prisma = getPrisma();
  const pagina = await lerPagina(
    f.pagina ?? 1,
    DECISOES_POR_PAGINA,
    async () => (await prisma.coreRegistro.groupBy({ by: ["lancamentoId"], where })).length,
    (skip, take) =>
      prisma.coreRegistro.groupBy({ by: ["lancamentoId"], where, _max: { canceladoEm: true }, orderBy: { _max: { canceladoEm: "desc" } }, skip, take }),
  );
  const lancamentos = pagina.itens.map((g) => g.lancamentoId);
  if (!lancamentos.length) return { ...pagina, itens: [] };
  const pernas = await prisma.coreRegistro.findMany({
    where: { tenantId, empresaId, lancamentoId: { in: lancamentos } },
    select: {
      lancamentoId: true, dc: true, valor: true, canceladoEm: true, canceladoPorId: true, motivoCancelamento: true, ordemComposicao: true,
      conta: { select: { codigo: true, descricao: true } },
      transacao: {
        select: {
          id: true, data: true, historico: true, dc: true, valor: true, status: true, deletedAt: true,
          importacao: { select: { nomeArquivo: true } },
        },
      },
    },
    orderBy: [{ ordemComposicao: { sort: "asc", nulls: "first" } }],
  });
  const usuarios = [...new Set(pernas.map((p) => p.canceladoPorId).filter((u): u is string => !!u))];
  const nomes = new Map(
    usuarios.length ? (await prisma.user.findMany({ where: { id: { in: usuarios } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]) : [],
  );
  const itens = lancamentos.flatMap((lancamentoId) => {
    const doLancamento = pernas.filter((p) => p.lancamentoId === lancamentoId);
    const t = doLancamento[0]?.transacao;
    if (!t) return [];
    // A perna da CLASSIFICAÇÃO tem o D/C da transação; a outra é a contrapartida bancária.
    const classificacao = doLancamento.filter((p) => p.dc === t.dc);
    const p = doLancamento[0];
    return [
      {
        lancamentoId,
        canceladoEm: p.canceladoEm!,
        por: p.canceladoPorId ? (nomes.get(p.canceladoPorId) ?? null) : null,
        motivo: p.motivoCancelamento,
        contas: classificacao.map((x) => x.conta),
        transacao: { id: t.id, data: t.data, historico: t.historico, dc: t.dc, valor: t.valor, status: t.deletedAt ? "excluida" : t.status, arquivo: t.importacao?.nomeArquivo ?? null },
      },
    ];
  });
  return { ...pagina, itens };
}

export type ContagensDoNeo = { pendencias: number; classificadas: number; erros: number; desfeitas: number };

/** As contagens das vistas do NEO com os mesmos recortes da lista (o resumo do original). */
export async function contagensDoNeo(tenantId: string, empresaId: string, f: FiltroDoHistorico): Promise<ContagensDoNeo> {
  const zero = { pendencias: 0, classificadas: 0, erros: 0, desfeitas: 0 };
  if (!(await empresaDoTenant(tenantId, empresaId))) return zero;
  const daTransacao = ondeDaTransacao(f.mes, f.recorte);
  if (!daTransacao) return zero;
  const prisma = getPrisma();
  const busca = f.busca?.trim();
  const associada = ondeDaDecisao(tenantId, empresaId, "associada", f)!;
  const erro = ondeDaDecisao(tenantId, empresaId, "erro", f)!;
  const desfeitas = ondeDasDesfeitas(tenantId, empresaId, f)!;
  const [pendencias, classificadas, erros, grupos] = await Promise.all([
    prisma.coreTransacao.count({
      where: { tenantId, empresaId, status: "pendente", deletedAt: null, ...daTransacao, ...(f.agenciaId ? { agenciaId: f.agenciaId } : {}), ...(busca ? { historico: { contains: busca } } : {}) },
    }),
    prisma.coreNeoDecisao.count({ where: associada }),
    prisma.coreNeoDecisao.count({ where: erro }),
    prisma.coreRegistro.groupBy({ by: ["lancamentoId"], where: desfeitas }),
  ]);
  return { pendencias, classificadas, erros, desfeitas: grupos.length };
}
