"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { foraDoEscritorio, mensagemDeForaDoEscritorio } from "@/lib/auth/doEscritorio";
import { logAudit } from "@/lib/audit";
import { lerNotaDaGrade, mediaDasNotas } from "@/lib/desenvolvimento/gradeDoCiclo";

// A grade do ciclo (09/12/2026, MEL-1280, D-AVA-1 escolha C e D-AVA-2): linhas
// = pessoas, colunas = competências, a nota dada na própria célula. Eram uma
// página por pessoa ("Avaliar Ana Ribeiro") e um formulário de selecionar
// colaborador no pé do ciclo. Toda gravação vai para a Auditoria.

export type ResultadoDaNota = { error: string } | { ok: true; media: number | null };
export type EstadoDaAvaliacao = { error: string } | null;

/** A nota de uma pessoa numa competência; vazio tira a nota. A média da pessoa é refeita na hora. */
export async function gravarNotaDaGrade(cycleId: string, personId: string, competencyId: string, valor: string): Promise<ResultadoDaNota> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_avaliacoes", "gerir"))) return { error: "Sem permissão para avaliar colaboradores." };

  const nota = lerNotaDaGrade(valor);
  if (nota === undefined) return { error: "A nota vai de 0 a 10." };

  const prisma = getPrisma();
  const [cycle, person, competency] = await Promise.all([
    prisma.evaluationCycle.findFirst({ where: { id: cycleId, tenantId: ctx.tenantId }, select: { id: true, name: true } }),
    prisma.person.findFirst({ where: { id: personId, tenantId: ctx.tenantId }, select: { id: true, name: true } }),
    prisma.competency.findFirst({ where: { id: competencyId, tenantId: ctx.tenantId }, select: { id: true, name: true } }),
  ]);
  if (!cycle) return { error: "Ciclo não encontrado." };
  if (!person) return { error: "Colaborador não encontrado." };
  if (!competency) return { error: "Competência não encontrada." };

  const tenantId = ctx.tenantId;
  const userId = ctx.userId;
  let media: number | null = null;
  try {
    media = await prisma.$transaction(async (tx) => {
      const avaliacao = await tx.evaluation.upsert({
        where: { cycleId_personId: { cycleId, personId } },
        create: { tenantId, cycleId, personId, evaluatorUserId: userId },
        update: { evaluatorUserId: userId, evaluationDate: new Date() },
        select: { id: true },
      });
      if (nota === null) {
        await tx.evaluationScore.deleteMany({ where: { evaluationId: avaliacao.id, competencyId } });
      } else {
        await tx.evaluationScore.upsert({
          where: { evaluationId_competencyId: { evaluationId: avaliacao.id, competencyId } },
          create: { tenantId, evaluationId: avaliacao.id, competencyId, score: nota.toFixed(2) },
          update: { score: nota.toFixed(2) },
        });
      }
      const notas = await tx.evaluationScore.findMany({ where: { evaluationId: avaliacao.id }, select: { score: true } });
      const m = mediaDasNotas(notas.map((n) => Number(n.score)));
      await tx.evaluation.update({ where: { id: avaliacao.id }, data: { averageScore: m === null ? null : m.toFixed(2) } });
      return m;
    });
  } catch (err) {
    console.error("[gravarNotaDaGrade]", err);
    return { error: "Erro ao gravar a nota." };
  }

  await logAudit({
    tenantId,
    userId,
    action: "folha.avaliacao_nota_gravada",
    metadata: { nome: cycle.name, cicloId: cycleId, pessoa: person.name, personId, competencia: competency.name, nota },
  });

  revalidatePath(`/avaliacoes/${cycleId}`);
  revalidatePath(`/pessoas/${personId}`);
  return { ok: true, media };
}

/** "+ Avaliar colaboradores": as pessoas entram na grade do ciclo, ainda sem nota. */
export async function incluirNaGrade(cycleId: string, _prev: EstadoDaAvaliacao, form: FormData): Promise<EstadoDaAvaliacao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_avaliacoes", "gerir"))) return { error: "Sem permissão para avaliar colaboradores." };

  const prisma = getPrisma();
  const cycle = await prisma.evaluationCycle.findFirst({ where: { id: cycleId, tenantId: ctx.tenantId }, select: { id: true, name: true, active: true } });
  if (!cycle) return { error: "Ciclo não encontrado." };
  if (!cycle.active) return { error: "O ciclo está encerrado." };

  const personIds = [...new Set(form.getAll("personId").filter((v): v is string => typeof v === "string" && v.length > 0))];
  if (personIds.length === 0) return { error: "Escolha ao menos um colaborador." };
  if (personIds.length > 500) return { error: "Escolha até 500 colaboradores por vez." };
  const fora = await foraDoEscritorio(ctx.tenantId, { pessoa: personIds });
  if (fora) return { error: mensagemDeForaDoEscritorio(fora) };

  const tenantId = ctx.tenantId;
  const userId = ctx.userId;
  let incluidos = 0;
  try {
    const r = await prisma.evaluation.createMany({
      data: personIds.map((personId) => ({ tenantId, cycleId, personId, evaluatorUserId: userId })),
      skipDuplicates: true,
    });
    incluidos = r.count;
  } catch (err) {
    console.error("[incluirNaGrade]", err);
    return { error: "Erro ao incluir os colaboradores." };
  }

  await logAudit({
    tenantId,
    userId,
    action: "folha.avaliacao_pessoas_incluidas",
    metadata: { nome: cycle.name, cicloId: cycleId, pessoas: personIds.length, incluidos },
  });

  revalidatePath(`/avaliacoes/${cycleId}`);
  return null;
}

/** As observações, o plano de desenvolvimento e o prazo de melhoria da pessoa, no painel ao lado da grade. */
export async function salvarDesenvolvimento(cycleId: string, personId: string, _prev: EstadoDaAvaliacao, form: FormData): Promise<EstadoDaAvaliacao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_avaliacoes", "gerir"))) return { error: "Sem permissão para avaliar colaboradores." };

  const prisma = getPrisma();
  const [cycle, person] = await Promise.all([
    prisma.evaluationCycle.findFirst({ where: { id: cycleId, tenantId: ctx.tenantId }, select: { id: true, name: true } }),
    prisma.person.findFirst({ where: { id: personId, tenantId: ctx.tenantId }, select: { id: true, name: true } }),
  ]);
  if (!cycle) return { error: "Ciclo não encontrado." };
  if (!person) return { error: "Colaborador não encontrado." };

  const notes = (form.get("notes") as string | null)?.trim() || null;
  const developmentPlan = (form.get("developmentPlan") as string | null)?.trim() || null;
  const prazo = (form.get("improvementDeadline") as string | null)?.trim() || "";
  const improvementDeadline = prazo ? new Date(`${prazo.slice(0, 10)}T00:00:00Z`) : null;
  if (improvementDeadline && Number.isNaN(improvementDeadline.getTime())) return { error: "Prazo de melhoria inválido." };
  // Volta para a grade com os filtros de antes (só um endereço do próprio ciclo).
  const voltar = (form.get("voltar") as string | null) ?? "";
  const destino = voltar.startsWith(`/avaliacoes/${cycleId}`) && !voltar.includes("//") ? voltar : `/avaliacoes/${cycleId}`;

  try {
    await prisma.evaluation.upsert({
      where: { cycleId_personId: { cycleId, personId } },
      create: { tenantId: ctx.tenantId, cycleId, personId, evaluatorUserId: ctx.userId, notes, developmentPlan, improvementDeadline },
      update: { evaluatorUserId: ctx.userId, evaluationDate: new Date(), notes, developmentPlan, improvementDeadline },
    });
  } catch (err) {
    console.error("[salvarDesenvolvimento]", err);
    return { error: "Erro ao salvar a avaliação." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.avaliacao_desenvolvimento_salvo",
    metadata: { nome: cycle.name, cicloId: cycleId, pessoa: person.name, personId },
  });

  revalidatePath(`/avaliacoes/${cycleId}`);
  revalidatePath(`/pessoas/${personId}`);
  redirect(destino);
}
