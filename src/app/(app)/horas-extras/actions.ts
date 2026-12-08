"use server";

// A aprovação das horas extras (07/12/2026, MIG-1173, etapa 3 do DP único,
// decisão 3): aprovar leva a hora extra à competência do mês, como lançamento
// da rubrica de hora extra (src/lib/dp/horasExtrasServidor.ts); reprovar tira
// da fila. Quem gere a tela de Horas extras aprova, como na ficha.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { lancarHoraExtraNaFolha } from "@/lib/dp/horasExtrasServidor";
import { recusaDaFolha } from "@/lib/dp2/acoesComuns";

async function horaExtraPendente(entryId: string) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return null;
  // Aprovar lança na competência: só o setor dono da tela, não o "Também em…" (08/12/2026, BUG-1273).
  if (await recusaDaFolha(ctx, "dp_horas_extras")) return null;
  const he = await getPrisma().overtimeEntry.findFirst({
    where: { id: entryId, tenantId: ctx.tenantId, status: { in: ["LANCADO", "PENDENTE_APROVACAO"] }, person: await scopedPersonWhere(ctx) },
    select: { id: true, personId: true },
  });
  return he ? { ctx, he } : null;
}

export async function aprovarHoraExtra(entryId: string): Promise<void> {
  const r = await horaExtraPendente(entryId);
  if (!r) return;
  await getPrisma().overtimeEntry.update({ where: { id: r.he.id }, data: { status: "APROVADO" } });
  await lancarHoraExtraNaFolha(r.ctx.tenantId, r.he.id, r.ctx.userId);
  revalidatePath("/horas-extras");
  revalidatePath(`/pessoas/${r.he.personId}`);
}

export async function reprovarHoraExtra(entryId: string): Promise<void> {
  const r = await horaExtraPendente(entryId);
  if (!r) return;
  await getPrisma().overtimeEntry.update({ where: { id: r.he.id }, data: { status: "REPROVADO" } });
  revalidatePath("/horas-extras");
  revalidatePath(`/pessoas/${r.he.personId}`);
}
