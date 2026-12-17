// A porta da área da Controladoria (17/12/2026, FUN-1427 a FUN-1432).
//
// A área é o módulo `controladoria_painel`, da Controladoria. Honorário é dado
// de outro módulo: o valor em reais, a aba de reajustes e o relatório só
// aparecem para quem também abre Contratos e honorários.

import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import type { AuthContext } from "@/lib/auth/context";

export const MODULO_DA_CONTROLADORIA = "controladoria_painel";

export type PoderesNaControladoria = { verHonorarios: boolean; reajustar: boolean; agir: boolean };

export async function poderesNaControladoria(ctx: AuthContext): Promise<PoderesNaControladoria> {
  const [verHonorarios, reajustar, agir] = await Promise.all([
    podeNoModulo(ctx, "controladoria_honorarios", "ver"),
    podeNoModulo(ctx, "controladoria_honorarios", "agir"),
    podeNoModulo(ctx, "controladoria_painel", "agir"),
  ]);
  return { verHonorarios, reajustar, agir };
}

/** Para as páginas: o contexto e o que a pessoa pode, ou 404. */
export async function abrirControladoria() {
  const { ctx } = await abrirTelaDoModulo("controladoria_painel");
  return { ctx, tenantId: ctx.tenantId!, poderes: await poderesNaControladoria(ctx) };
}
