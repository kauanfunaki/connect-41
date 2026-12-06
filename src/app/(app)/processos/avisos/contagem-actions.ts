"use server";

import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { contarAvisosPendentes } from "@/lib/societario/avisos";

/**
 * O número do item Avisos da Junta no menu do Societário (06/12/2026,
 * MEL-1148), conferido a cada minuto (`useNumeroConferido`), como o dos
 * Chamados. Só para quem abre a tela; falha devolve zero: o número some, o
 * menu não quebra.
 */
export async function contarAvisosDaJuntaDoMenuAction(): Promise<number> {
  try {
    const ctx = await getAuthContext();
    if (!ctx.tenantId || !ctx.userId) return 0;
    if (!(await podeNoModulo(ctx, "societario_avisos", "ver"))) return 0;
    return await contarAvisosPendentes(ctx.tenantId);
  } catch (err) {
    console.error("[menu] avisos da Junta", err);
    return 0;
  }
}
