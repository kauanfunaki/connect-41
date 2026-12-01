// O que as ações do DP 2 usam em comum (01/12/2026): quem pode, os campos do
// formulário, a empresa e a competência na faixa da empresa em foco.
//
// Cada funcionalidade nova do DP 2 tem as ações num arquivo próprio em
// src/app/(app)/dp2/acoes/ (um "use server" por tema), que importa daqui, em
// vez de crescer o actions.ts: com vários PRs abertos, todos mexiam no mesmo
// arquivo e no mesmo ponto, e cada merge dava conflito.

import { revalidatePath } from "next/cache";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo, type NivelNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";

export type Acesso = { ctx: AuthContext; tenantId: string; userId: string };

/** Quem pode no módulo do DP 2, conferido de novo em cada ação (Server Function aceita POST direto). */
export async function acesso(modulo: string, nivel: NivelNoModulo): Promise<Acesso | null> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  // A competência serve também ao 13º salário: quem tem um dos dois módulos
  // abre, calcula e fecha as parcelas.
  const modulos = modulo === "dp2_competencia" ? ["dp2_competencia", "dp2_decimo"] : [modulo];
  for (const m of modulos) if (await podeNoModulo(ctx, m, nivel)) return { ctx, tenantId: ctx.tenantId, userId: ctx.userId };
  return null;
}

export const texto = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const marcado = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";

export const erro = (t: string): EstadoDoDp2 => ({ ok: false, texto: t });
export const SEM_PERMISSAO = erro("Sem permissão para isto no DP 2.");

/** A empresa do escritório, dentro da faixa da empresa em foco; o texto da recusa, se não. */
export async function empresaDoEscritorio(a: Acesso, companyId: string): Promise<string | null> {
  if (!companyId) return "Escolha a empresa.";
  const empresa = await getPrisma().company.findFirst({ where: { id: companyId, tenantId: a.tenantId }, select: { id: true } });
  if (!empresa) return "Empresa não encontrada.";
  return recusaDoFoco(a.ctx, [companyId]);
}

/** A competência do escritório, dentro da faixa da empresa em foco. */
export async function competenciaEditavel(a: Acesso, competenciaId: string) {
  const comp = await getPrisma().dp2Competencia.findFirst({ where: { id: competenciaId, tenantId: a.tenantId } });
  if (!comp) return { erro: "Competência não encontrada." } as const;
  const foraDoFoco = await recusaDoFoco(a.ctx, [comp.companyId]);
  if (foraDoFoco) return { erro: foraDoFoco } as const;
  return { comp } as const;
}

export function revalidarCompetencia(id?: string) {
  revalidatePath("/dp2");
  revalidatePath("/dp2/competencia");
  revalidatePath("/dp2/decimo-terceiro");
  if (id) revalidatePath(`/dp2/competencia/${id}`);
}
