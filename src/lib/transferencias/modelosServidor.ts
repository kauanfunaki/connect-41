// Os modelos de transferência que valem no escritório, lidos do banco
// (17/12/2026, FUN-1439). As regras estão em ./modelos.ts.

import { canActOnSector, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { setorDoModulo } from "@/lib/modules";
import { getPrisma } from "@/lib/prisma";
import type { HandoffTemplate } from "@/lib/handoffTemplates";
import { juntarModelos } from "./modelos";

/**
 * Quem administra os modelos: a Controladoria e o administrador. O setor que
 * só enxerga o painel pelo "Também em…" não mexe: os modelos valem para o
 * escritório inteiro.
 */
export async function podeAdministrarModelos(ctx: AuthContext): Promise<boolean> {
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "controladoria_painel", "agir"))) return false;
  const dono = await setorDoModulo(ctx.tenantId, "controladoria_painel");
  return dono !== null && canActOnSector(ctx, dono);
}

/** Os modelos ativos e os excluídos do escritório. */
export async function modelosDoEscritorio(tenantId: string) {
  return juntarModelos(await getPrisma().handoffTemplate.findMany({ where: { tenantId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }));
}

/** O modelo de uma transferência já enviada, mesmo excluído depois. */
export async function modeloDaTransferencia(tenantId: string, key: string | null): Promise<HandoffTemplate | null> {
  if (!key) return null;
  const { ativos, excluidos } = await modelosDoEscritorio(tenantId);
  return [...ativos, ...excluidos].find((m) => m.key === key) ?? null;
}

/** Quantas vezes cada modelo foi usado no escritório. */
export async function usosDosModelos(tenantId: string): Promise<Record<string, number>> {
  const usos = await getPrisma().handoff.groupBy({ by: ["templateKey"], where: { tenantId, templateKey: { not: null } }, _count: { _all: true } });
  return Object.fromEntries(usos.flatMap((u) => (u.templateKey ? [[u.templateKey, u._count._all]] : [])));
}
