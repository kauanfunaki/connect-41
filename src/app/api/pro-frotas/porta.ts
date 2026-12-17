// A porta das rotas da validação Pro Frotas (17/12/2026, FUN-1437). São rotas, e
// não Server Actions, pelo tamanho: o resultado de uma quinzena passa de alguns
// megabytes, e a action para em 10.

import { NextResponse } from "next/server";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo, type NivelNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { ehUuid } from "@/lib/contabil-core/entradas";

export const recusa = (erro: string, status: number) => NextResponse.json({ error: erro }, { status, headers: { "Cache-Control": "no-store" } });

type Aberta = { ok: true; ctx: AuthContext; tenantId: string; userId: string } | { ok: false; resposta: NextResponse };

export async function abrirPorta(nivel: NivelNoModulo): Promise<Aberta> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, resposta: recusa("Entre de novo no Connect.", 401) };
  if (!(await podeNoModulo(ctx, "bpo_pro_frotas", nivel))) return { ok: false, resposta: recusa("Você não tem acesso à Validação Pro Frotas.", 403) };
  return { ok: true, ctx, tenantId: ctx.tenantId, userId: ctx.userId };
}

/** A empresa do pedido: deste escritório e, com uma em foco, dentro dele. */
export async function empresaDoPedido(p: { ctx: AuthContext; tenantId: string }, id: string): Promise<{ id: string; name: string } | NextResponse> {
  const empresa = ehUuid(id) ? await getPrisma().company.findFirst({ where: { id, tenantId: p.tenantId }, select: { id: true, name: true } }) : null;
  if (!empresa) return recusa("Empresa não encontrada.", 404);
  const fora = await recusaDoFoco(p.ctx, [empresa.id]);
  return fora ? recusa(fora, 409) : empresa;
}
