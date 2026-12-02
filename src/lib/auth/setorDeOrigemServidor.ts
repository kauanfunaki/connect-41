import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import { setorDeOrigem } from "./setorDeOrigem";
import type { AuthContext } from "./context";

/**
 * O setor de origem da pessoa (ver `setorDeOrigem.ts`), só se ele está ativo
 * no escritório em que ela está. Nulo: sem setor de origem, ou ele foi
 * desativado — e aí vale o comportamento de antes (o seletor). Um por
 * requisição.
 */
export const setorDeOrigemAtivo = cache(async (ctx: Pick<AuthContext, "role" | "originSector" | "tenantId">): Promise<string | null> => {
  const codigo = setorDeOrigem(ctx);
  if (!codigo || !ctx.tenantId) return null;
  const setor = await getPrisma().sector.findFirst({ where: { tenantId: ctx.tenantId, code: codigo, active: true }, select: { code: true } });
  return setor?.code ?? null;
});
