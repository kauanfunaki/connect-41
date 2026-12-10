"use server";

import { foraDoEscritorio, mensagemDeForaDoEscritorio } from "@/lib/auth/doEscritorio";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { TrainingParticipantStatus } from "@/generated/prisma/enums";
import { getAuthContext, podeExcluir } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { logAudit } from "@/lib/audit";

export type TrainingParticipantState = { error: string } | null;

export async function adicionarParticipante(
  trainingId: string,
  classId: string,
  _prev: TrainingParticipantState,
  form: FormData
): Promise<TrainingParticipantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_treinamentos", "gerir"))) return { error: "Sem permissão para adicionar participantes." };

  const prisma = getPrisma();
  const trainingClass = await prisma.trainingClass.findFirst({ where: { id: classId, tenantId: ctx.tenantId, trainingId } });
  if (!trainingClass) return { error: "Turma não encontrada." };

  const personId = form.get("personId") as string;
  if (!personId) return { error: "Selecione um colaborador." };
  const fora = await foraDoEscritorio(ctx.tenantId, { pessoa: personId });
  if (fora) return { error: mensagemDeForaDoEscritorio(fora) };

  try {
    await prisma.trainingParticipant.create({
      data: { tenantId: ctx.tenantId, classId, personId },
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Este colaborador já está nesta turma." };
    console.error("[adicionarParticipante]", err);
    return { error: "Erro ao adicionar participante." };
  }

  revalidatePath(`/treinamentos/${trainingId}/turmas/${classId}`);
  return null;
}

export async function atualizarParticipante(
  trainingId: string,
  classId: string,
  participantId: string,
  _prev: TrainingParticipantState,
  form: FormData
): Promise<TrainingParticipantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_treinamentos", "gerir"))) return { error: "Sem permissão para atualizar participantes." };

  const status = form.get("status") as TrainingParticipantStatus;
  if (!Object.values(TrainingParticipantStatus).includes(status)) return { error: "Status inválido." };

  const prisma = getPrisma();
  const existing = await prisma.trainingParticipant.findFirst({ where: { id: participantId, tenantId: ctx.tenantId, classId } });
  if (!existing) return { error: "Participante não encontrado." };

  try {
    await prisma.trainingParticipant.update({ where: { id: participantId }, data: { status } });
  } catch (err) {
    console.error("[atualizarParticipante]", err);
    return { error: "Erro ao atualizar participante." };
  }

  revalidatePath(`/treinamentos/${trainingId}/turmas/${classId}`);
  return null;
}

export async function removerParticipante(trainingId: string, classId: string, participantId: string): Promise<void> {
  const ctx = await getAuthContext();
  // Excluir: só o administrador (13/10/2026). Era quem gere o módulo no setor.
  if (!ctx.tenantId || !podeExcluir(ctx) || !(await podeNoModulo(ctx, "dp_treinamentos", "gerir"))) return;

  const prisma = getPrisma();
  const existing = await prisma.trainingParticipant.findFirst({ where: { id: participantId, tenantId: ctx.tenantId, classId } });
  if (!existing) return;

  try {
    await prisma.trainingParticipant.delete({ where: { id: participantId } });
  } catch (err) {
    console.error("[removerParticipante]", err);
    return;
  }

  revalidatePath(`/treinamentos/${trainingId}/turmas/${classId}`);
}

// ── Em lote (09/12/2026, MEL-1280) ──────────────────────────────────────────
// D-TRE-3: "+ Adicionar participantes" escolhe várias pessoas de uma vez numa
// janela. D-TRE-2: a caixa de marcar e a barra do lote ("Marcar como
// Realizado", "Ausente") e o seletor da linha, que grava ao escolher. As duas
// gravam na Auditoria.

/** As situações que se marcam à mão: "Vencido" sai da escolha, porque a validade calcula o vencimento. */
const MARCAVEIS: TrainingParticipantStatus[] = Object.values(TrainingParticipantStatus).filter((s) => s !== "VENCIDO");

export async function adicionarParticipantes(
  trainingId: string,
  classId: string,
  _prev: TrainingParticipantState,
  form: FormData
): Promise<TrainingParticipantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_treinamentos", "gerir"))) return { error: "Sem permissão para adicionar participantes." };

  const prisma = getPrisma();
  const trainingClass = await prisma.trainingClass.findFirst({
    where: { id: classId, tenantId: ctx.tenantId, trainingId },
    select: { id: true, date: true, training: { select: { name: true } } },
  });
  if (!trainingClass) return { error: "Turma não encontrada." };

  const personIds = [...new Set(form.getAll("personId").filter((v): v is string => typeof v === "string" && v.length > 0))];
  if (personIds.length === 0) return { error: "Escolha ao menos um colaborador." };
  if (personIds.length > 500) return { error: "Escolha até 500 colaboradores por vez." };
  const fora = await foraDoEscritorio(ctx.tenantId, { pessoa: personIds });
  if (fora) return { error: mensagemDeForaDoEscritorio(fora) };

  let criados = 0;
  try {
    const r = await prisma.trainingParticipant.createMany({
      data: personIds.map((personId) => ({ tenantId: ctx.tenantId, classId, personId })),
      skipDuplicates: true,
    });
    criados = r.count;
  } catch (err) {
    console.error("[adicionarParticipantes]", err);
    return { error: "Erro ao adicionar participantes." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.treinamento_participantes_adicionados",
    metadata: { nome: trainingClass.training.name, turmaId: classId, data: trainingClass.date.toISOString().slice(0, 10), pessoas: personIds.length, adicionados: criados },
  });

  revalidatePath(`/treinamentos/${trainingId}/turmas/${classId}`);
  revalidatePath(`/treinamentos/${trainingId}`);
  return null;
}

export async function marcarSituacaoDosParticipantes(
  trainingId: string,
  classId: string,
  participantIds: string[],
  status: string
): Promise<TrainingParticipantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_treinamentos", "gerir"))) return { error: "Sem permissão para atualizar participantes." };
  if (!MARCAVEIS.includes(status as TrainingParticipantStatus)) return { error: "Situação inválida." };
  const ids = [...new Set(participantIds.filter((v) => typeof v === "string" && v.length > 0))].slice(0, 1000);
  if (ids.length === 0) return { error: "Marque ao menos um participante." };

  const prisma = getPrisma();
  const trainingClass = await prisma.trainingClass.findFirst({
    where: { id: classId, tenantId: ctx.tenantId, trainingId },
    select: { id: true, date: true, training: { select: { name: true } } },
  });
  if (!trainingClass) return { error: "Turma não encontrada." };

  let marcados = 0;
  try {
    const r = await prisma.trainingParticipant.updateMany({
      where: { id: { in: ids }, tenantId: ctx.tenantId, classId },
      data: { status: status as TrainingParticipantStatus },
    });
    marcados = r.count;
  } catch (err) {
    console.error("[marcarSituacaoDosParticipantes]", err);
    return { error: "Erro ao marcar a situação." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.treinamento_situacao_marcada",
    metadata: { nome: trainingClass.training.name, turmaId: classId, data: trainingClass.date.toISOString().slice(0, 10), situacao: status, participantes: marcados },
  });

  revalidatePath(`/treinamentos/${trainingId}/turmas/${classId}`);
  return null;
}
