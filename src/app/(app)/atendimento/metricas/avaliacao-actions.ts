"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullAccess } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { lerChaveDoCard } from "@/lib/atendimento/avaliacao";
import { summarizeAgentEvaluations } from "@/lib/ai";

// A Avaliação da equipe, em Atendimento › Métricas (era a tela Conversas até
// 04/12/2026, MEL-1060). Lê o Atendimento próprio desde 02/12/2026
// (MIG-967). A lista de conversas do Chatwoot, o vínculo de contato e o
// carregamento de mensagens que moravam aqui saíram com ele.

const MAX_EVALUATIONS_FOR_SUMMARY = 30;

// Resumo consolidado de um atendente — sob demanda (nunca automático, custo
// de IA só quando o usuário pede). A chave do card é refeita aqui a partir do
// banco, nunca confiando em avaliações que o cliente diga que são do grupo.
export async function gerarResumoAgente(groupKey: string, agentLabel: string): Promise<{ error: string } | { ok: true }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullAccess(ctx.role)) return { error: "Sem permissão para gerar resumo." };

  // A chave carrega o trecho: o resumo da triagem de alguém não pode sair
  // sobre os atendimentos da tratativa dele.
  const chave = lerChaveDoCard(groupKey);
  if (!chave) return { error: "Atendente inválido." };

  const prisma = getPrisma();
  const matching = await prisma.atendimentoAvaliacao.findMany({
    where: { tenantId: ctx.tenantId, segmento: chave.tipo, atendenteUserId: chave.atendenteUserId, foraDaAvaliacao: false },
    orderBy: { avaliadoEm: "desc" },
    take: MAX_EVALUATIONS_FOR_SUMMARY,
    select: { cicloId: true, score: true, writingScore: true, slaScore: true, reasoning: true },
  });
  if (matching.length === 0) return { error: "Nenhuma avaliação encontrada para este atendente." };

  try {
    const result = await summarizeAgentEvaluations(
      ctx.tenantId,
      agentLabel,
      matching.map((m) => ({ conversationId: m.cicloId, score: m.score, writingScore: m.writingScore, slaScore: m.slaScore, reasoning: m.reasoning })),
      { userId: ctx.userId, entityType: "atendente", entityId: groupKey }
    );

    await prisma.agentEvaluationSummary.upsert({
      where: { tenantId_groupKey: { tenantId: ctx.tenantId, groupKey } },
      create: {
        tenantId: ctx.tenantId,
        groupKey,
        summary: result.summary,
        exampleConversationIds: result.examples,
        evaluationCount: matching.length,
      },
      update: {
        summary: result.summary,
        exampleConversationIds: result.examples,
        evaluationCount: matching.length,
        generatedAt: new Date(),
      },
    });
  } catch (err) {
    console.error("[gerarResumoAgente]", err);
    return { error: err instanceof Error ? err.message : "Erro ao gerar resumo." };
  }

  revalidatePath("/atendimento/metricas");
  return { ok: true };
}

/**
 * Tira um atendimento da Avaliação (atendimento de teste, que distorce a média
 * de quem apareceu nele). **Não apaga a conversa nem a nota**: marca as notas
 * do atendimento como fora da avaliação, e elas saem da média e não são
 * refeitas se ele reabrir.
 *
 * **Só SUPER_ADMIN**, como era: quem tira um atendimento muda a nota de outra
 * pessoa, e isso não é rotina de administração do escritório.
 */
export async function excluirConversaDaAvaliacao(cicloId: string): Promise<{ error: string } | { ok: true }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || ctx.role !== "SUPER_ADMIN") {
    return { error: "Só um SUPER_ADMIN pode tirar um atendimento da avaliação." };
  }

  const prisma = getPrisma();
  const { count } = await prisma.atendimentoAvaliacao.updateMany({
    where: { tenantId: ctx.tenantId, cicloId },
    data: { foraDaAvaliacao: true },
  });
  if (count === 0) return { error: "Atendimento não encontrado." };

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "atendimento.avaliacao.retirada",
    entityType: "AtendimentoCiclo",
    entityId: cicloId,
  });

  revalidatePath("/atendimento/metricas");
  return { ok: true };
}
