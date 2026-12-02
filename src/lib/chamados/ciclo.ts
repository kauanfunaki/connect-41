// O ciclo de prazo do chamado (02/12/2026, funcionalidade-980, 2ª parte do
// modelo ITIL). O prazo começa quando o chamado fica com o setor — no fim da
// triagem, na abertura sem triagem ou na aprovação —, e não mais quando alguém
// põe "Em andamento" à mão (o chamado esquecido em Aberto ficava sem prazo nem
// alerta). A primeira resposta é marcada na primeira mensagem pública da equipe
// (era gravada igual ao começo, e o indicador dava sempre "no prazo").

import type { Prisma } from "@/generated/prisma/client";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { SLA_PADRAO, somarMinutosUteis } from "./sla";
import type { Prioridade } from "./regras";

type Tx = Prisma.TransactionClient;

/** Os feriados do escritório, como datas "AAAA-MM-DD", para o calendário do prazo. */
export async function feriadosDoPrazo(tenantId: string): Promise<Set<string>> {
  return new Set((await feriadosDoEscritorio(tenantId)).keys());
}

/** Abre o ciclo do prazo se o chamado não tem um em curso. */
export async function abrirCicloSeFaltar(tx: Tx, tenantId: string, ticket: { id: string; priority: Prioridade }, agora: Date): Promise<void> {
  const ultimo = await tx.helpdeskSlaCycle.findFirst({ where: { tenantId, ticketId: ticket.id }, orderBy: { cycleNumber: "desc" }, select: { cycleNumber: true, resolvedAt: true } });
  if (ultimo && !ultimo.resolvedAt) return;
  const politica = (await tx.helpdeskSlaPolicy.findUnique({ where: { tenantId_priority: { tenantId, priority: ticket.priority } } })) ?? SLA_PADRAO[ticket.priority];
  const feriados = await feriadosDoPrazo(tenantId);
  await tx.helpdeskSlaCycle.create({
    data: {
      tenantId,
      ticketId: ticket.id,
      cycleNumber: (ultimo?.cycleNumber ?? 0) + 1,
      openedAt: agora,
      firstResponseDueAt: somarMinutosUteis(agora, politica.firstResponseMinutes, feriados),
      resolutionDueAt: somarMinutosUteis(agora, politica.resolutionMinutes, feriados),
      firstResponseAt: null,
    },
  });
}

/** A primeira mensagem pública da equipe marca a primeira resposta do ciclo em curso. */
export async function marcarPrimeiraResposta(tx: Tx, tenantId: string, ticketId: string, agora: Date): Promise<void> {
  await tx.helpdeskSlaCycle.updateMany({ where: { tenantId, ticketId, resolvedAt: null, firstResponseAt: null }, data: { firstResponseAt: agora } });
}

/** Situações em que o chamado ainda espera alguém da equipe pegar: o "Novo" do ITIL. */
export const AINDA_NOVO = ["ABERTO", "NA_FILA"] as const;
export const aindaNovo = (status: string) => (AINDA_NOVO as readonly string[]).includes(status);
