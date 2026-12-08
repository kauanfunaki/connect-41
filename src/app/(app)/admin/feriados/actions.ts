"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import { validarDiaDoCadastro } from "@/lib/datas/diasSemExpediente";

export type HolidayState = { error: string } | null;

export async function criarFeriado(_prev: HolidayState, form: FormData): Promise<HolidayState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para cadastrar feriados." };

  const texto = (campo: string) => (form.get(campo) as string | null)?.trim() || null;
  const prisma = getPrisma();

  // O feriado oficial do dia: o nacional (entra sozinho, 21/10/2026 — cadastrar
  // de novo só duplicaria) ou o estadual/municipal já cadastrado.
  const cadastrados = await prisma.holiday.findMany({ where: { tenantId: ctx.tenantId, kind: "FERIADO" }, select: { date: true, name: true } });
  const doCadastro = new Map(cadastrados.map((h) => [h.date.toISOString().slice(0, 10), h.name]));
  const feriadoOficial = (dia: string) =>
    feriadosNacionais(Number(dia.slice(0, 4))).find((f) => f.data === dia)?.nome ?? doCadastro.get(dia) ?? null;

  // Desde 07/12/2026 (FUN-1192): ponte, troca de feriado e férias coletivas.
  const lido = validarDiaDoCadastro(
    { tipo: texto("kind"), data: texto("date"), nome: texto("name"), fim: texto("endDate"), feriadoTrabalhado: texto("workedDate") },
    feriadoOficial,
  );
  if ("erro" in lido) return { error: lido.erro };
  const { dia } = lido;

  try {
    await prisma.holiday.create({
      data: {
        tenantId: ctx.tenantId,
        date: new Date(dia.data),
        name: dia.nome,
        kind: dia.tipo,
        endDate: dia.fim ? new Date(dia.fim) : null,
        workedDate: dia.feriadoTrabalhado ? new Date(dia.feriadoTrabalhado) : null,
      },
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe um dia cadastrado nesta data." };
    console.error("[criarFeriado]", err);
    return { error: "Erro ao cadastrar." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "holiday.create",
    entityType: "Holiday",
    metadata: { name: dia.nome, date: dia.data, kind: dia.tipo, endDate: dia.fim, workedDate: dia.feriadoTrabalhado },
  });

  revalidatePath("/admin/feriados");
  redirect(`/admin/feriados?ano=${dia.data.slice(0, 4)}`);
}

export async function excluirFeriado(id: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) return;

  const prisma = getPrisma();
  const existing = await prisma.holiday.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!existing) return;

  try {
    await prisma.holiday.delete({ where: { id } });
  } catch (err) {
    console.error("[excluirFeriado]", err);
    return;
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "holiday.delete", entityType: "Holiday", entityId: id, metadata: { name: existing.name } });

  revalidatePath("/admin/feriados");
}
