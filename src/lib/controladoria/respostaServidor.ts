// Os contatos dos quatro canais num período (17/12/2026, FUN-1431): o que foi
// aberto nele, com a primeira resposta e o fim.

import { getPrisma } from "@/lib/prisma";
import { SO_DO_CONNECT } from "@/lib/handoffs";
import type { Contato } from "./resposta";

export async function contatosDoPeriodo(tenantId: string, de: Date, ate: Date): Promise<Contato[]> {
  const prisma = getPrisma();
  const aberto = { gte: de, lt: ate };
  const [solicitacoes, ciclos, chamados, transferencias] = await Promise.all([
    prisma.serviceRequest.findMany({
      where: { tenantId, createdAt: aberto, status: { not: "CANCELADA" } },
      select: { sectorCode: true, createdAt: true, firstResponseAt: true, closedAt: true, responseDue: true },
    }),
    prisma.atendimentoCiclo.findMany({ where: { tenantId, abertoEm: aberto }, select: { id: true, sectorCode: true, abertoEm: true, encerradoEm: true } }),
    prisma.helpdeskSlaCycle.findMany({
      where: { tenantId, openedAt: aberto, ticket: { status: { not: "CANCELADO" } } },
      select: { openedAt: true, firstResponseAt: true, firstResponseDueAt: true, resolvedAt: true, ticket: { select: { handlingSectorCode: true } } },
    }),
    prisma.handoffSector.findMany({ where: { tenantId, createdAt: aberto, handoff: SO_DO_CONNECT }, select: { id: true, sectorCode: true, createdAt: true, resolvedAt: true } }),
  ]);

  const idsDosCiclos = ciclos.map((c) => c.id);
  const idsDasPartes = transferencias.map((t) => t.id);
  const [mensagens, comecos] = await Promise.all([
    idsDosCiclos.length > 0
      ? prisma.atendimentoMensagem.groupBy({ by: ["cicloId"], where: { cicloId: { in: idsDosCiclos }, direcao: "SAIDA", interna: false, automatica: false }, _min: { createdAt: true } })
      : [],
    idsDasPartes.length > 0
      ? prisma.handoffEvent.groupBy({ by: ["handoffSectorId"], where: { tenantId, handoffSectorId: { in: idsDasPartes }, type: { in: ["STARTED", "RETURNED", "DONE"] } }, _min: { createdAt: true } })
      : [],
  ]);
  const primeiraMensagem = new Map(mensagens.map((m) => [m.cicloId, m._min.createdAt]));
  const comecou = new Map(comecos.map((e) => [e.handoffSectorId, e._min.createdAt]));

  return [
    ...solicitacoes.map((s): Contato => ({ canal: "solicitacao", setor: s.sectorCode, abertoEm: s.createdAt, respondidoEm: s.firstResponseAt, resolvidoEm: s.closedAt, responderAte: s.responseDue })),
    ...ciclos.map((c): Contato => ({ canal: "whatsapp", setor: c.sectorCode, abertoEm: c.abertoEm, respondidoEm: primeiraMensagem.get(c.id) ?? null, resolvidoEm: c.encerradoEm, responderAte: null })),
    ...chamados.map((c): Contato => ({ canal: "chamado", setor: c.ticket.handlingSectorCode, abertoEm: c.openedAt, respondidoEm: c.firstResponseAt, resolvidoEm: c.resolvedAt, responderAte: c.firstResponseDueAt })),
    ...transferencias.map((t): Contato => ({ canal: "transferencia", setor: t.sectorCode, abertoEm: t.createdAt, respondidoEm: comecou.get(t.id) ?? null, resolvidoEm: t.resolvedAt, responderAte: null })),
  ];
}
