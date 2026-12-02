// A avaliação de um atendimento encerrado: lê o ciclo, corta nos trechos, pede
// a nota de escrita à IA e grava (02/12/2026, MIG-967). As regras estão em
// `avaliacao.ts`; aqui só banco e IA.
//
// Roda quando alguém encerra o atendimento (`encerrarAction`, depois da
// resposta), no lugar da rotina externa que avaliava as conversas do Chatwoot.
// Atendimento encerrado antes disto não é avaliado de trás para frente.

import { getPrisma } from "@/lib/prisma";
import { isModuleEnabled } from "@/lib/modules";
import { evaluateConversationWriting } from "@/lib/ai";
import { barreiraDoCiclo, notaDeSla, transcricao, trechosDoCiclo, type MensagemAvaliavel } from "./avaliacao";
import { configDoAtendimento } from "./contexto";

/** O módulo da tela da Avaliação (Conversas, no setor Controladoria). */
export const MODULO_DA_AVALIACAO = "controladoria_conversas";

/**
 * Avalia um atendimento encerrado, uma nota por trecho. Refaz se o atendimento
 * reabriu e foi encerrado de novo; trecho que deixou de existir sai. Atendimento
 * tirado da avaliação por um super admin não é refeito.
 */
export async function avaliarCiclo(tenantId: string, cicloId: string, triagem: string): Promise<void> {
  const prisma = getPrisma();
  const ciclo = await prisma.atendimentoCiclo.findFirst({
    where: { id: cicloId, tenantId },
    select: {
      id: true,
      situacao: true,
      encerradoEm: true,
      movimentos: { select: { tipo: true, paraSector: true, createdAt: true } },
      avaliacoes: { where: { foraDaAvaliacao: true }, select: { id: true }, take: 1 },
    },
  });
  if (!ciclo || ciclo.situacao !== "ENCERRADO" || !ciclo.encerradoEm) return;
  if (ciclo.avaliacoes.length > 0) return;

  const mensagens: MensagemAvaliavel[] = await prisma.atendimentoMensagem.findMany({
    where: { tenantId, cicloId, interna: false },
    orderBy: { createdAt: "asc" },
    select: { direcao: true, senderUserId: true, automatica: true, body: true, midiaTipo: true, createdAt: true },
  });

  const trechos = trechosDoCiclo(mensagens, barreiraDoCiclo(ciclo.movimentos, triagem), ciclo.encerradoEm);
  const ids = [...new Set(mensagens.map((m) => m.senderUserId).filter((x): x is string => !!x))];
  const nomes = new Map(
    (ids.length ? await prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name])
  );

  const avaliadoEm = new Date();
  for (const t of trechos) {
    const slaScore = notaDeSla(t);
    // `SISTEMA` e sem `userId`: a nota é efeito do encerramento, não um pedido de alguém.
    const { writingScore, reasoning } = await evaluateConversationWriting(tenantId, transcricao(t.mensagens, nomes), {
      trigger: "SISTEMA",
      entityType: "atendimento",
      entityId: cicloId,
    });
    const escrita = Math.max(0, Math.min(50, Math.round(writingScore)));
    const dados = { atendenteUserId: t.atendenteUserId, score: escrita + slaScore, writingScore: escrita, slaScore, reasoning, avaliadoEm };
    await prisma.atendimentoAvaliacao.upsert({
      where: { cicloId_segmento: { cicloId, segmento: t.tipo } },
      create: { tenantId, cicloId, segmento: t.tipo, ...dados },
      update: dados,
    });
  }
  await prisma.atendimentoAvaliacao.deleteMany({ where: { cicloId, segmento: { notIn: trechos.map((t) => t.tipo) } } });
}

/**
 * O gancho do encerramento: avalia só com a tela da Avaliação ligada (sem ela,
 * ninguém veria a nota e a IA gastaria à toa). Nunca lança — a avaliação que
 * falha não desfaz o encerramento; fica no log.
 */
export async function avaliarAoEncerrar(tenantId: string, cicloId: string): Promise<void> {
  try {
    if (!(await isModuleEnabled(tenantId, MODULO_DA_AVALIACAO))) return;
    const cfg = await configDoAtendimento(tenantId);
    if (!cfg.enabled) return;
    await avaliarCiclo(tenantId, cicloId, cfg.triagem);
  } catch (err) {
    console.error("[atendimento:avaliacao] falha ao avaliar o atendimento", cicloId, err);
  }
}
