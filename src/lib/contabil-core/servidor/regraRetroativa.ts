import "server-only";

// Aplicar uma regra aos lançamentos já classificados, com aprovação (09/12/2026, porte do ADR-021 e de
// `domain/regras/retroativa.py` do contabil-core `453cce8`; as partes puras estão em motor/regraRetroativa.ts).
//
// O QUE A APROVAÇÃO REESCREVE: todos os lançamentos do período que casam com o padrão da regra (a mesma função
// do motor), qualquer que seja a origem da classificação atual: a própria regra, outra regra, favorecido/
// cliente, manual ou composição. A prévia separa cada origem para quem decide ver o que está aprovando.
//
// O QUE ELA PRESERVA: notas fiscais e comprovantes continuam vinculados (a reescrita troca as partidas, não
// desfaz a classificação). As partidas antigas não são apagadas: ficam canceladas com o número do pedido, e o
// antes e o depois de cada lançamento ficam em `core_regras_retroativas_alteracoes`.
//
// No Connect, quem decide é quem GERE o setor Contábil (decisão do Angelo, 09/12/2026); no original, o cargo
// coordenador. Quem pediu nunca decide o próprio pedido (aqui e no CHECK do banco).

import { getPrisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { corta } from "@/lib/revisao-contabil/motor/py";
import type { Dc } from "../motor/regras";
import { normalizarHistoricoContabil } from "../motor/texto";
import {
  camposQueMudamOResultado,
  casaComARegra,
  emPeriodoExportado,
  ESTRATEGIA_RETROATIVA,
  historicoDeSaida,
  jaEstaComoARegra,
  MAX_LANCAMENTOS_RETROATIVOS,
  montarPrevia,
  ordenarPartidas,
  origemDaClassificacao,
  recusaDaRegra,
  TERMO_DE_RESPONSABILIDADE,
  type Alvo,
  type PartidaDoAlvo,
  type Periodo,
  type Previa,
  type RegraCongelada,
} from "../motor/regraRetroativa";
import { dataDoDia, dia, empresaDoTenant, falha, NAO_ENCONTRADA, ok, type Resultado } from "./base";
import { contaBancaria, gravarDecisao, gravarPartidas, type Tx } from "./neo";

type Cliente = Tx | ReturnType<typeof getPrisma>;

async function congelar(db: Cliente, empresaId: string, regraId: string): Promise<RegraCongelada | null> {
  const r = await db.coreRegra.findFirst({
    where: { id: regraId, empresaId, deletedAt: null },
    select: { id: true, descricao: true, historico: true, dc: true, agenciaId: true, contaId: true, manterHistorico: true, tipo: true, ativa: true, conta: { select: { codigo: true, descricao: true } } },
  });
  if (!r) return null;
  return {
    id: r.id, descricao: r.descricao, historico: r.historico, dc: r.dc as Dc, agenciaId: r.agenciaId, contaId: r.contaId,
    contaCodigo: r.conta?.codigo ?? null, contaDescricao: r.conta?.descricao ?? null, manterHistorico: r.manterHistorico, tipo: r.tipo, ativa: r.ativa,
  };
}

const periodoInvalido = (de: string, ate: string) => (de > ate ? "A data inicial não pode ser depois da data final." : null);

/**
 * Os lançamentos que a aplicação reescreveria e quantos já estão iguais (`_selecionar`). `travar` segura as
 * transações (FOR UPDATE) na aprovação, para nada mudar entre a prévia refeita e a escrita.
 */
async function selecionar(db: Cliente, tenantId: string, empresaId: string, r: RegraCongelada, de: string, ate: string, travar = false): Promise<{ alvos: Alvo[]; semMudanca: number }> {
  const where = {
    tenantId, empresaId, dc: r.dc, status: "processada", deletedAt: null,
    data: { gte: dataDoDia(de), lte: dataDoDia(ate) },
    ...(r.agenciaId ? { agenciaId: r.agenciaId } : {}),
  };
  if (travar) {
    await (db as Tx).$queryRaw`SELECT id FROM core_transacoes WHERE tenantId = ${tenantId} AND empresaId = ${empresaId} AND dc = ${r.dc} AND status = 'processada' AND deletedAt IS NULL AND data >= ${dataDoDia(de)} AND data <= ${dataDoDia(ate)} FOR UPDATE`;
  }
  const transacoes = (
    await db.coreTransacao.findMany({ where, select: { id: true, data: true, valor: true, historico: true, dc: true }, orderBy: [{ data: "asc" }, { id: "asc" }] })
  ).filter((t) => casaComARegra(r, t));
  if (!transacoes.length) return { alvos: [], semMudanca: 0 };

  const ids = transacoes.map((t) => t.id);
  const partidas = new Map<string, PartidaDoAlvo[]>();
  const decisoes = new Map<string, { regraId: string | null; estrategia: string | null }>();
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500);
    const [ps, ds] = await Promise.all([
      db.coreRegistro.findMany({
        where: { tenantId, empresaId, transacaoId: { in: lote }, deletedAt: null },
        select: { id: true, lancamentoId: true, transacaoId: true, contaId: true, dc: true, valor: true, descricao: true, historico: true, tipoRegra: true, ordemComposicao: true },
      }),
      // Do mais antigo para o mais novo: a última escrita vence.
      db.coreNeoDecisao.findMany({ where: { tenantId, empresaId, transacaoId: { in: lote }, resultado: "associada" }, select: { transacaoId: true, regraId: true, estrategia: true }, orderBy: { processadoEm: "asc" } }),
    ]);
    for (const p of ps) {
      const lista = partidas.get(p.transacaoId!) ?? [];
      lista.push({ ...p, valor: p.valor.toString() });
      partidas.set(p.transacaoId!, lista);
    }
    for (const d of ds) decisoes.set(d.transacaoId, { regraId: d.regraId, estrategia: d.estrategia });
  }

  const exportacoes = await db.coreExportacao.findMany({ where: { tenantId, empresaId, status: "concluido" }, select: { filtroDe: true, filtroAte: true } });
  const periodos: Periodo[] = exportacoes.map((e) => ({ de: e.filtroDe ? dia(e.filtroDe) : null, ate: e.filtroAte ? dia(e.filtroAte) : null }));

  const alvos: Alvo[] = [];
  let semMudanca = 0;
  for (const t of transacoes) {
    const ps = ordenarPartidas(partidas.get(t.id) ?? [], r.dc);
    // `processada` sem partidas é resíduo inconsistente, não lançamento.
    if (!ps.length) continue;
    const transacao = { id: t.id, data: dia(t.data), valor: t.valor.toString(), historico: t.historico, dc: t.dc };
    if (jaEstaComoARegra(r, transacao, ps)) {
      semMudanca++;
      continue;
    }
    alvos.push({ transacao, partidas: ps, origem: origemDaClassificacao(r.id, ps, decisoes.get(t.id) ?? null), exportado: emPeriodoExportado(transacao.data, periodos) });
  }
  return { alvos, semMudanca };
}

async function rotulosDeConta(db: Cliente, empresaId: string): Promise<Map<string, string>> {
  const contas = await db.corePlanoConta.findMany({ where: { empresaId }, select: { id: true, codigo: true, descricao: true } });
  return new Map(contas.map((c) => [c.id, `${c.codigo} ${c.descricao}`.trim()]));
}

/** Só lê: a mesma conta feita no pedido e de novo na decisão. */
export async function previaDaRegraRetroativa(tenantId: string, empresaId: string, regraId: string, de: string, ate: string): Promise<Resultado<Previa>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const invalido = periodoInvalido(de, ate);
  if (invalido) return falha(invalido);
  const prisma = getPrisma();
  const r = await congelar(prisma, empresaId, regraId);
  if (!r) return falha("Regra não encontrada nesta empresa.");
  const recusa = recusaDaRegra(r);
  if (recusa) return falha(recusa);
  const { alvos, semMudanca } = await selecionar(prisma, tenantId, empresaId, r, de, ate);
  return ok(montarPrevia(r, de, ate, alvos, semMudanca, await rotulosDeConta(prisma, empresaId)));
}

const PEDIDO_PENDENTE = "Já existe um pedido pendente para esta regra. Aguarde a decisão ou cancele-o.";

/** O pedido: congela a regra e a prévia. Nada muda nos lançamentos. */
export async function solicitarRegraRetroativa(
  tenantId: string,
  userId: string,
  empresaId: string,
  p: { regraId: string; de: string; ate: string; motivo: string },
): Promise<Resultado<{ id: string; previa: Previa; regra: RegraCongelada }>> {
  const motivo = p.motivo.trim();
  if (motivo.length < 3) return falha("Diga por que a regra deve valer para os lançamentos já classificados.");
  const r = await previaDaRegraRetroativa(tenantId, empresaId, p.regraId, p.de, p.ate);
  if (!r.ok) return r;
  const previa = r.valor;
  if (!previa.total) return falha("Nenhum lançamento do período seria alterado por esta regra.");
  if (previa.total > MAX_LANCAMENTOS_RETROATIVOS) {
    return falha(`O pedido alcançaria ${previa.total} lançamentos; o limite é ${MAX_LANCAMENTOS_RETROATIVOS}. Reduza o período.`);
  }
  const prisma = getPrisma();
  const regra = (await congelar(prisma, empresaId, p.regraId))!;
  try {
    // `chavePendente` (única) segura a corrida entre dois pedidos simultâneos para a mesma regra.
    const criada = await prisma.coreRegraRetroativa.create({
      data: {
        tenantId, empresaId, regraId: regra.id, status: "pendente", dataDe: dataDoDia(p.de), dataAte: dataDoDia(p.ate), motivo: corta(motivo, 500),
        regraSnapshot: regra as unknown as Prisma.InputJsonValue, previaSolicitacao: previa as unknown as Prisma.InputJsonValue, solicitadoPorId: userId, chavePendente: regra.id,
      },
      select: { id: true },
    });
    return ok({ id: criada.id, previa, regra });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return falha(PEDIDO_PENDENTE);
    throw e;
  }
}

/** Quem pediu desiste. Não é decisão: quem gere não precisa agir. */
export async function cancelarRegraRetroativa(tenantId: string, userId: string, empresaId: string, id: string): Promise<Resultado<{ regra: string }>> {
  const prisma = getPrisma();
  const s = await prisma.coreRegraRetroativa.findFirst({ where: { id, tenantId, empresaId }, select: { status: true, solicitadoPorId: true, regraSnapshot: true } });
  if (!s) return falha("Pedido não encontrado.");
  if (s.solicitadoPorId !== userId) return falha("Só quem fez o pedido pode cancelá-lo.");
  if (s.status !== "pendente") return falha("Só pedidos pendentes podem ser cancelados.");
  const n = await prisma.coreRegraRetroativa.updateMany({ where: { id, status: "pendente" }, data: { status: "cancelada", chavePendente: null } });
  if (!n.count) return falha("Só pedidos pendentes podem ser cancelados.");
  return ok({ regra: (s.regraSnapshot as unknown as RegraCongelada).historico });
}

const DECISOR_E_SOLICITANTE = "Quem fez o pedido não pode decidi-lo. Outra pessoa que gere o setor Contábil precisa decidir.";

export async function rejeitarRegraRetroativa(tenantId: string, userId: string, empresaId: string, id: string, motivo: string): Promise<Resultado<{ regra: string }>> {
  const texto = motivo.trim();
  if (texto.length < 3) return falha("Diga por que o pedido foi rejeitado.");
  const prisma = getPrisma();
  const s = await prisma.coreRegraRetroativa.findFirst({ where: { id, tenantId, empresaId }, select: { status: true, solicitadoPorId: true, regraSnapshot: true } });
  if (!s) return falha("Pedido não encontrado.");
  if (s.solicitadoPorId === userId) return falha(DECISOR_E_SOLICITANTE);
  if (s.status !== "pendente") return falha("Este pedido já foi decidido ou cancelado.");
  const n = await prisma.coreRegraRetroativa.updateMany({
    where: { id, status: "pendente" },
    data: { status: "rejeitada", chavePendente: null, decididoPorId: userId, decididoEm: new Date(), decisaoObservacao: corta(texto, 500) },
  });
  if (!n.count) return falha("Este pedido já foi decidido ou cancelado.");
  return ok({ regra: (s.regraSnapshot as unknown as RegraCongelada).historico });
}

type Aprovada = { regra: string; lancamentosAlterados: number; porOrigem: Previa["porOrigem"]; emPeriodoExportado: number };

/**
 * Aprova e aplica, tudo ou nada, numa transação de banco. A prévia é refeita aqui e é ela que é aplicada e
 * gravada: entre o pedido e a decisão podem ter entrado lançamentos novos, e o que quem aprova assume é o que de
 * fato foi alterado. A regra editada depois do pedido recusa: aprovaria algo diferente do pedido.
 */
export async function aprovarRegraRetroativa(
  tenantId: string,
  userId: string,
  empresaId: string,
  id: string,
  p: { aceitoTermo: boolean; observacao: string | null },
): Promise<Resultado<Aprovada>> {
  if (!p.aceitoTermo) return falha("Para aprovar é preciso aceitar o termo de responsabilidade.");
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const pedido = await prisma.coreRegraRetroativa.findFirst({ where: { id, tenantId, empresaId }, select: { regraSnapshot: true } });
  if (!pedido) return falha("Pedido não encontrado.");
  const congelada = pedido.regraSnapshot as unknown as RegraCongelada;
  const quemAprova = await prisma.user.findFirst({ where: { id: userId }, select: { name: true, email: true } });
  const nomeDeQuemAprova = quemAprova?.name || quemAprova?.email || "quem gere o setor";
  // A conta do banco de cada agência (criada fora da transação, como no NEO: `contaBancaria` abre a sua).
  const agencias = await prisma.coreAgencia.findMany({ where: { tenantId, empresaId, deletedAt: null, ...(congelada.agenciaId ? { id: congelada.agenciaId } : {}) }, select: { id: true } });
  const contasDoBanco = new Map<string, string>();
  for (const a of agencias) contasDoBanco.set(a.id, await contaBancaria(tenantId, empresaId, a.id));

  return prisma.$transaction(
    async (tx) => {
      const [s] = await tx.$queryRaw<{ id: string; status: string; solicitadoPorId: string; regraId: string; dataDe: Date; dataAte: Date }[]>`
        SELECT id, status, solicitadoPorId, regraId, dataDe, dataAte FROM core_regras_retroativas WHERE id = ${id} AND tenantId = ${tenantId} AND empresaId = ${empresaId} FOR UPDATE`;
      if (!s) return falha<Aprovada>("Pedido não encontrado.");
      if (s.solicitadoPorId === userId) return falha<Aprovada>(DECISOR_E_SOLICITANTE);
      if (s.status !== "pendente") return falha<Aprovada>("Este pedido já foi decidido ou cancelado.");
      await tx.$queryRaw`SELECT id FROM core_regras WHERE id = ${s.regraId} FOR UPDATE`;
      const atual = await congelar(tx, empresaId, s.regraId);
      if (!atual || camposQueMudamOResultado(atual) !== camposQueMudamOResultado(congelada)) {
        return falha<Aprovada>("A regra mudou depois do pedido. Rejeite este pedido e peça para abrirem um novo com a regra atual.");
      }
      const de = dia(s.dataDe);
      const ate = dia(s.dataAte);
      const { alvos, semMudanca } = await selecionar(tx, tenantId, empresaId, congelada, de, ate, true);
      if (alvos.length > MAX_LANCAMENTOS_RETROATIVOS) {
        return falha<Aprovada>(`O pedido passou a alcançar ${alvos.length} lançamentos; o limite é ${MAX_LANCAMENTOS_RETROATIVOS}.`);
      }
      const rotulos = await rotulosDeConta(tx, empresaId);
      const previa = montarPrevia(congelada, de, ate, alvos, semMudanca, rotulos);

      const base = { tenantId, empresaId };
      const agora = new Date();
      const motivoDoCancelamento = corta(`Regra aplicada aos lançamentos anteriores (pedido ${id})`, 300);
      for (const a of alvos) {
        const t = await tx.coreTransacao.findUniqueOrThrow({ where: { id: a.transacao.id }, select: { id: true, agenciaId: true, historico: true, dc: true, valor: true, data: true } });
        const contaDoBanco = contasDoBanco.get(t.agenciaId) ?? (await contaBancaria(tenantId, empresaId, t.agenciaId));
        // As partidas antigas ficam canceladas com o número do pedido; a transação continua classificada e os
        // documentos ligados (diferente de "Desfazer", que a devolve à fila e solta nota e comprovante).
        await tx.coreRegistro.updateMany({
          where: { id: { in: a.partidas.map((x) => x.id) } },
          data: { deletedAt: agora, canceladoEm: agora, canceladoPorId: userId, motivoCancelamento: motivoDoCancelamento, chaveAtiva: null, chavePadraoAtiva: null },
        });
        const historico = historicoDeSaida(congelada, t);
        await gravarPartidas(tx, base, t, { contaId: congelada.contaId, descricao: congelada.descricao, historico, dc: congelada.dc, tipoRegra: congelada.tipo }, contaDoBanco);
        await gravarDecisao(tx, base, t.id, {
          resultado: "associada", regraId: congelada.id, contaId: congelada.contaId, estrategia: ESTRATEGIA_RETROATIVA,
          motivo: `Regra '${congelada.historico}' aplicada aos lançamentos anteriores; aprovada por ${nomeDeQuemAprova} (pedido ${id})`,
        });
        await tx.coreRegraRetroativaAlteracao.create({
          data: {
            tenantId, empresaId, solicitacaoId: id, transacaoId: t.id, origem: a.origem, emPeriodoExportado: a.exportado,
            antes: a.partidas.map((x) => ({ ...x, conta: rotulos.get(x.contaId) ?? x.contaId })),
            depois: { contaId: congelada.contaId, conta: previa.contaNova, descricao: normalizarHistoricoContabil(congelada.descricao), historico: normalizarHistoricoContabil(historico) },
          },
        });
      }
      await tx.coreRegraRetroativa.update({
        where: { id },
        data: {
          status: "aprovada", chavePendente: null, decididoPorId: userId, decididoEm: agora, decisaoObservacao: p.observacao?.trim() ? corta(p.observacao.trim(), 500) : null,
          termoAceito: TERMO_DE_RESPONSABILIDADE, previaDecisao: previa as unknown as Prisma.InputJsonValue, lancamentosAlterados: alvos.length,
        },
      });
      return ok({ regra: congelada.historico, lancamentosAlterados: alvos.length, porOrigem: previa.porOrigem, emPeriodoExportado: previa.emPeriodoExportado });
    },
    { timeout: 120_000 },
  );
}

/** Os pedidos de uma regra que a exclusão da regra cancela (o 2.1 do checklist: "cancela pedido retroativo pendente"). */
export async function cancelarPedidosDaRegra(tx: Tx, regraId: string): Promise<number> {
  return (await tx.coreRegraRetroativa.updateMany({ where: { regraId, status: "pendente" }, data: { status: "cancelada", chavePendente: null, decisaoObservacao: "A regra foi excluída." } })).count;
}

export type PedidoRetroativo = {
  id: string;
  status: string;
  dataDe: string;
  dataAte: string;
  motivo: string;
  regra: RegraCongelada;
  previa: Previa;
  solicitadoPorId: string;
  solicitadoPor: string;
  decididoPor: string | null;
  decididoEm: Date | null;
  decisaoObservacao: string | null;
  lancamentosAlterados: number | null;
  createdAt: Date;
};

/** Os pedidos da empresa: os pendentes primeiro, depois os decididos (os 50 mais recentes). */
export async function listarPedidosRetroativos(tenantId: string, empresaId: string): Promise<PedidoRetroativo[]> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return [];
  const prisma = getPrisma();
  const [pendentes, decididos] = await Promise.all([
    prisma.coreRegraRetroativa.findMany({ where: { tenantId, empresaId, status: "pendente" }, orderBy: { createdAt: "asc" } }),
    prisma.coreRegraRetroativa.findMany({ where: { tenantId, empresaId, status: { not: "pendente" } }, orderBy: { updatedAt: "desc" }, take: 50 }),
  ]);
  const todos = [...pendentes, ...decididos];
  const pessoas = new Set(todos.flatMap((s) => [s.solicitadoPorId, s.decididoPorId].filter((x): x is string => !!x)));
  const usuarios = pessoas.size ? await prisma.user.findMany({ where: { id: { in: [...pessoas] }, tenantId }, select: { id: true, name: true, email: true } }) : [];
  const nome = new Map(usuarios.map((u) => [u.id, u.name || u.email]));
  return todos.map((s) => ({
    id: s.id,
    status: s.status,
    dataDe: dia(s.dataDe),
    dataAte: dia(s.dataAte),
    motivo: s.motivo,
    regra: s.regraSnapshot as unknown as RegraCongelada,
    previa: (s.previaDecisao ?? s.previaSolicitacao) as unknown as Previa,
    solicitadoPorId: s.solicitadoPorId,
    solicitadoPor: nome.get(s.solicitadoPorId) ?? "—",
    decididoPor: s.decididoPorId ? (nome.get(s.decididoPorId) ?? "—") : null,
    decididoEm: s.decididoEm,
    decisaoObservacao: s.decisaoObservacao,
    lancamentosAlterados: s.lancamentosAlterados,
    createdAt: s.createdAt,
  }));
}

export async function contarPedidosPendentes(tenantId: string, empresaId: string): Promise<number> {
  return getPrisma().coreRegraRetroativa.count({ where: { tenantId, empresaId, status: "pendente" } });
}
