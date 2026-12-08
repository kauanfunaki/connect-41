// A porta da tela Ceci (08/12/2026): o módulo "Ceci" do setor, ou o
// Administrador e o Super Admin mesmo sem ele — provisório até a decisão do
// Kauan; o porquê em `abreACeciSemOModulo` (abasDaCeci.ts).

import { notFound } from "next/navigation";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { abreACeciSemOModulo } from "@/lib/ia/abasDaCeci";

export const MODULO_DA_CECI = "tech_ceci";

/** Se a pessoa abre a tela Ceci — para mostrar ou esconder o atalho. */
export async function podeAbrirACeci(ctx: AuthContext): Promise<boolean> {
  if (!ctx.tenantId) return false;
  if (abreACeciSemOModulo(ctx.role)) return true;
  return podeNoModulo(ctx, MODULO_DA_CECI, "ver");
}

/** Para a página: o contexto, ou o 404 de quem não abre (o mesmo do módulo). */
export async function abrirTelaDaCeci(): Promise<{ ctx: AuthContext }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  if (abreACeciSemOModulo(ctx.role)) return { ctx };
  const { ctx: doModulo } = await abrirTelaDoModulo(MODULO_DA_CECI);
  return { ctx: doModulo };
}
