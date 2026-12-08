"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { DayType, OvertimeStatus } from "@/generated/prisma/enums";
import { getAuthContext, podeExcluir } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { lancarHoraExtraNaFolha } from "@/lib/dp/horasExtrasServidor";
import { mesDaHoraExtra, textoDaEspera } from "@/lib/dp/horasExtras";

export type OvertimeState = { error: string } | null;
/**
 * Atualizar a situação: o erro, ou o aviso de que a hora extra aprovada ficou
 * fora da folha (08/12/2026, MIG-1173: sem a convenção da empresa, não lança).
 */
export type AtualizacaoDaHoraExtra = OvertimeState | { aviso: string };

function pick(form: FormData, key: string): string | null {
  return (form.get(key) as string)?.trim() || null;
}

async function assertPersonInScope(personId: string, ctx: Awaited<ReturnType<typeof getAuthContext>>) {
  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: personId, ...(await scopedPersonWhere(ctx)) },
    select: { id: true },
  });
  return !!person;
}

export async function criarHoraExtra(
  personId: string,
  _prev: OvertimeState,
  form: FormData
): Promise<OvertimeState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { error: "Sem permissão para lançar horas extras." };
  if (!(await assertPersonInScope(personId, ctx))) {
    return { error: "Pessoa não encontrada ou fora do seu escopo." };
  }

  const dateRaw = pick(form, "date");
  if (!dateRaw) return { error: "Informe a data." };
  const dayType = form.get("dayType") as DayType;
  if (!Object.values(DayType).includes(dayType)) return { error: "Tipo de dia inválido." };

  const prisma = getPrisma();
  try {
    await prisma.overtimeEntry.create({
      data: {
        tenantId: ctx.tenantId,
        personId,
        date: new Date(dateRaw),
        expectedShift: pick(form, "expectedShift"),
        owedHours: pick(form, "owedHours"),
        workedHours: pick(form, "workedHours"),
        overtimeHours: pick(form, "overtimeHours"),
        dayType,
        additionalRate: pick(form, "additionalRate"),
        justification: pick(form, "justification"),
        status: OvertimeStatus.PENDENTE_APROVACAO,
      },
    });
  } catch (err) {
    console.error("[criarHoraExtra]", err);
    return { error: "Erro ao lançar horas extras." };
  }

  revalidatePath(`/pessoas/${personId}`);
  return null;
}

export async function atualizarHoraExtra(
  personId: string,
  entryId: string,
  _prev: AtualizacaoDaHoraExtra,
  form: FormData
): Promise<AtualizacaoDaHoraExtra> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { error: "Sem permissão para atualizar lançamentos." };
  if (!(await assertPersonInScope(personId, ctx))) {
    return { error: "Pessoa não encontrada ou fora do seu escopo." };
  }

  const status = form.get("status") as OvertimeStatus;
  if (!Object.values(OvertimeStatus).includes(status)) return { error: "Status inválido." };

  const prisma = getPrisma();
  const existing = await prisma.overtimeEntry.findFirst({ where: { id: entryId, tenantId: ctx.tenantId, personId } });
  if (!existing) return { error: "Lançamento não encontrado." };

  let aviso: string | null = null;
  try {
    await prisma.overtimeEntry.update({ where: { id: entryId }, data: { status } });
    // Aprovada, a hora extra vai para a competência do mês (07/12/2026, MIG-1173, etapa 3 do DP único);
    // o que a segurar fora da folha (sem convenção, sem competência…) volta como aviso.
    if (status === OvertimeStatus.APROVADO) {
      const r = await lancarHoraExtraNaFolha(ctx.tenantId, entryId, ctx.userId);
      if (!r.lancada && r.motivo !== "JA_LANCADA" && r.motivo !== "NAO_APROVADA") {
        const { ano, mes } = mesDaHoraExtra(existing.date);
        aviso = textoDaEspera(r.motivo, ano, mes);
      }
    }
  } catch (err) {
    console.error("[atualizarHoraExtra]", err);
    return { error: "Erro ao atualizar lançamento." };
  }

  revalidatePath(`/pessoas/${personId}`);
  return aviso ? { aviso } : null;
}

export async function excluirHoraExtra(personId: string, entryId: string): Promise<void> {
  const ctx = await getAuthContext();
  // Excluir: só o administrador (13/10/2026). Antes, quem gere o módulo no setor.
  if (!ctx.tenantId || !podeExcluir(ctx) || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return;
  if (!(await assertPersonInScope(personId, ctx))) return;

  const prisma = getPrisma();
  const existing = await prisma.overtimeEntry.findFirst({ where: { id: entryId, tenantId: ctx.tenantId, personId } });
  if (!existing) return;

  try {
    await prisma.overtimeEntry.delete({ where: { id: entryId } });
  } catch (err) {
    console.error("[excluirHoraExtra]", err);
    return;
  }

  revalidatePath(`/pessoas/${personId}`);
}
