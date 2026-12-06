"use server";

// A visão em que os quadros do setor abrem (02/12/2026, melhoria-953): quem
// coordena escolhe Lista ou Kanban, e vale para todos do setor.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canManageSector } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { ROTULO_DA_VISAO, ehVisaoDoQuadro, visaoDoSetor } from "@/lib/kanban/visaoDoQuadro";

export async function salvarVisaoDosQuadros(sectorCode: string, visao: string): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  const { tenantId, userId } = ctx;
  if (!tenantId || !userId) return { error: "Sua sessão expirou. Entre de novo para salvar." };
  if (!canManageSector(ctx, sectorCode)) return { error: "Só a coordenação do setor muda a visão dos quadros." };
  if (!ehVisaoDoQuadro(visao)) return { error: "Escolha Lista ou Kanban." };

  const prisma = getPrisma();
  const setor = await prisma.sector.findUnique({
    where: { tenantId_code: { tenantId, code: sectorCode } },
    select: { id: true, boardView: true },
  });
  if (!setor) return { error: "Esse setor não existe mais." };
  const antes = visaoDoSetor(setor.boardView);
  if (antes === visao && setor.boardView != null) return;

  try {
    await prisma.sector.update({ where: { id: setor.id }, data: { boardView: visao } });
  } catch (err) {
    console.error("[salvarVisaoDosQuadros]", err);
    return { error: "Não deu para salvar. Tente de novo." };
  }

  await logAudit({
    tenantId,
    userId,
    action: "kanban.visao_dos_quadros",
    entityType: "Sector",
    entityId: setor.id,
    metadata: { setor: sectorCode, antes: ROTULO_DA_VISAO[antes], depois: ROTULO_DA_VISAO[visao] },
  });

  revalidatePath(`/setor/${sectorCode}`);
  // A aba Visão das Configurações do Quadro (06/12/2026, MEL-1136).
  revalidatePath(`/setor/${sectorCode}/configuracoes`);
  // Os quadros do setor abrem na visão nova na próxima visita.
  revalidatePath("/kanban/[id]", "page");
}
