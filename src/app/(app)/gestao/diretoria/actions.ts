"use server";

// Quem recebe o resumo "Para a diretoria" (02/12/2026, funcionalidade-989): a
// administração escolhe na Gestão; não fica fixo no código.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { lerDiretoria } from "@/lib/societario/paraDiretoria";

export async function salvarDiretoriaDoResumo(ids: unknown): Promise<{ ok: true } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Sua sessão expirou. Entre de novo para salvar." };
  if (!isFullWrite(ctx.role)) return { error: "Só a administração escolhe quem recebe o resumo." };

  const pedidos = lerDiretoria(ids);
  const prisma = getPrisma();
  // Só gente ativa do escritório.
  const validos = pedidos.length
    ? (await prisma.user.findMany({ where: { tenantId: ctx.tenantId, active: true, id: { in: pedidos } }, select: { id: true } })).map((u) => u.id)
    : [];
  const antes = lerDiretoria((await prisma.tenantSocietarioConfig.findUnique({ where: { tenantId: ctx.tenantId }, select: { diretoriaIds: true } }))?.diretoriaIds);
  await prisma.tenantSocietarioConfig.upsert({
    where: { tenantId: ctx.tenantId },
    create: { tenantId: ctx.tenantId, diretoriaIds: validos },
    update: { diretoriaIds: validos },
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "societario.diretoria_do_resumo",
    entityType: "TenantSocietarioConfig",
    entityId: ctx.tenantId,
    metadata: { antes: antes.length, depois: validos.length },
  });
  revalidatePath("/gestao/diretoria");
  return { ok: true };
}
