// Quem vê, quem age e quem coordena a conferência das inscrições estaduais
// (16/12/2026, MEL-1371): a mesma régua de Licenças, onde a tela mora. Ligar,
// desligar e "Atualizar agora" são da coordenação do setor.

import type { AuthContext } from "@/lib/auth/context";
import { canActOnSector, canManageSector, canViewSector } from "@/lib/auth/papeis";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";

const MODULO = "societario_licencas";

export type AcessoAsInscricoes = { tenantId: string; userId: string; podeAgir: boolean; coordena: boolean };

/** null = não vê (a página dá 404 e as actions recusam). */
export async function acessoAsInscricoes(ctx: AuthContext): Promise<AcessoAsInscricoes | null> {
  if (!ctx.tenantId || !ctx.userId) return null;
  if (!(await isModuleEnabled(ctx.tenantId, MODULO))) return null;
  const setores = (await setoresDoModulo(ctx.tenantId, MODULO)) ?? "societario";
  if (!canViewSector(ctx, setores)) return null;
  return { tenantId: ctx.tenantId, userId: ctx.userId, podeAgir: canActOnSector(ctx, setores), coordena: canManageSector(ctx, setores) };
}
