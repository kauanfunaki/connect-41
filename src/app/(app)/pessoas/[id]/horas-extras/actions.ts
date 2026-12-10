"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { DayType, OvertimeStatus } from "@/generated/prisma/enums";
import { getAuthContext, podeExcluir } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { lancarHoraExtraNaFolha, tirarHoraExtraDaFolha } from "@/lib/dp/horasExtrasServidor";
import { recusaDaFolha } from "@/lib/dp2/acoesComuns";
import { mesDaHoraExtra, recusaDaTrocaNaFicha, textoDaEspera, textoDaFolhaFechada, trocaTiraDaFolha } from "@/lib/dp/horasExtras";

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
  revalidatePath("/horas-extras");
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
  // Aprovar lança na competência, e sair da folha tira: só o setor dono da tela (08/12/2026, BUG-1273).
  const semFolha = await recusaDaFolha(ctx, "dp_horas_extras");
  if (semFolha) return { error: semFolha };
  if (!(await assertPersonInScope(personId, ctx))) {
    return { error: "Pessoa não encontrada ou fora do seu escopo." };
  }

  const status = form.get("status") as OvertimeStatus;
  if (!Object.values(OvertimeStatus).includes(status)) return { error: "Status inválido." };

  const prisma = getPrisma();
  const existing = await prisma.overtimeEntry.findFirst({ where: { id: entryId, tenantId: ctx.tenantId, personId } });
  if (!existing) return { error: "Lançamento não encontrado." };
  // "Enviado para folha" não se escolhe à mão, e sair da folha tira o
  // lançamento junto (08/12/2026, BUG-1273; a regra em src/lib/dp/horasExtras.ts).
  const recusa = recusaDaTrocaNaFicha(existing.status, status);
  if (recusa) return { error: recusa };
  if (status === existing.status) return null;
  if (trocaTiraDaFolha(existing.status, status)) {
    try {
      const r = await tirarHoraExtraDaFolha(ctx.tenantId, entryId, { situacao: status as "LANCADO" | "PENDENTE_APROVACAO" | "REPROVADO" });
      if (!r.ok) return { error: textoDaFolhaFechada("trocar", r.fechada.ano, r.fechada.mes) };
    } catch (err) {
      console.error("[atualizarHoraExtra]", err);
      return { error: "Erro ao atualizar lançamento." };
    }
    revalidatePath(`/pessoas/${personId}`);
    revalidatePath("/horas-extras");
    return null;
  }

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
  revalidatePath("/horas-extras");
  return aviso ? { aviso } : null;
}

export async function excluirHoraExtra(personId: string, entryId: string): Promise<OvertimeState> {
  const ctx = await getAuthContext();
  // Excluir: só o administrador (13/10/2026). Antes, quem gere o módulo no setor.
  if (!ctx.tenantId || !podeExcluir(ctx) || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { error: "Sem permissão para remover." };
  const semFolha = await recusaDaFolha(ctx, "dp_horas_extras");
  if (semFolha) return { error: semFolha };
  if (!(await assertPersonInScope(personId, ctx))) return { error: "Pessoa não encontrada ou fora do seu escopo." };

  const prisma = getPrisma();
  const existing = await prisma.overtimeEntry.findFirst({ where: { id: entryId, tenantId: ctx.tenantId, personId } });
  if (!existing) return { error: "Lançamento não encontrado." };

  // Remover leva o lançamento da competência junto; com a competência
  // fechada, recusa (08/12/2026, BUG-1273): antes, a hora extra saía e o
  // lançamento ficava na folha, pagando hora que não existia mais.
  try {
    const r = await tirarHoraExtraDaFolha(ctx.tenantId, entryId, "excluir");
    if (!r.ok) return { error: textoDaFolhaFechada("remover", r.fechada.ano, r.fechada.mes) };
  } catch (err) {
    console.error("[excluirHoraExtra]", err);
    return { error: "Erro ao remover o lançamento." };
  }

  revalidatePath(`/pessoas/${personId}`);
  revalidatePath("/horas-extras");
  return null;
}
