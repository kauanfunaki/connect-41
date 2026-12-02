import { getPrisma } from "@/lib/prisma";
import { contexto } from "./contexto";
import { detalhe } from "./consultas";
import { podeVerInterno } from "./acesso";

/**
 * O anexo do chamado para quem pede, com a mesma regra do download: no
 * chamado, quem vê o chamado (e o interno só a equipe); no rascunho, só quem o
 * escreve. Nulo quando não vê — a rota responde 404, sem dizer que existe.
 */
export async function anexoVisivel(id: string) {
  const c = await contexto();
  const a = await getPrisma().helpdeskAttachment.findFirst({ where: { id, tenantId: c.ctx.tenantId }, include: { draft: { select: { createdById: true } } } });
  if (!a) return null;
  if (a.ticketId) {
    await detalhe(c, a.ticketId);
    if (a.internal && !podeVerInterno(c.ctx, c.config)) return null;
  } else if (a.draft.createdById !== c.ctx.userId) return null;
  return a;
}
