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
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { setoresDoModulo } from "@/lib/modules";
import { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } from "@/lib/dp2/folhaPeloTambemEm";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";

export type Acesso = { ctx: AuthContext; tenantId: string; userId: string };

/**
 * Por que a pessoa não mexe na folha pela tela `modulo`: entra só pelo
 * "Também em…" (08/12/2026, BUG-1273; a regra em folhaPeloTambemEm.ts). Nulo: pode.
 */
export async function recusaDaFolha(ctx: AuthContext, modulo: string): Promise<string | null> {
  if (!ctx.tenantId) return null;
  return mexeNaFolha(ctx, (await setoresDoModulo(ctx.tenantId, modulo)) ?? []) ? null : TEXTO_DA_FOLHA_SO_DO_DONO;
}

/** A competência serve também ao 13º salário: quem tem um dos dois módulos abre, calcula e fecha as parcelas. */
const modulosDaAcao = (modulo: string) => (modulo === "dp2_competencia" ? ["dp2_competencia", "dp2_decimo"] : [modulo]);
const gravaNaFolha = (nivel: NivelNoModulo) => nivel === "agir" || nivel === "gerir";

/**
 * Quem pode no módulo do DP 2, conferido de novo em cada ação (Server Function
 * aceita POST direto). Agir e gerir pedem também o setor dono da tela ou o
 * acesso total: quem entra só pelo "Também em…" consulta (08/12/2026,
 * BUG-1273). Recusado, a ação responde com `semAcesso`, que diz por quê.
 */
export async function acesso(modulo: string, nivel: NivelNoModulo): Promise<Acesso | null> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  for (const m of modulosDaAcao(modulo)) {
    if (!(await podeNoModulo(ctx, m, nivel))) continue;
    if (gravaNaFolha(nivel) && (await recusaDaFolha(ctx, m))) continue;
    return { ctx, tenantId: ctx.tenantId, userId: ctx.userId };
  }
  return null;
}

/**
 * A recusa de `acesso`: o texto do "Também em…" para quem alcança a tela só
 * por ele (o mesmo do botão desabilitado), ou o "Sem permissão" de sempre.
 */
export async function semAcesso(modulo: string, nivel: NivelNoModulo): Promise<EstadoDoDp2> {
  const ctx = await getAuthContext();
  if (ctx.tenantId && gravaNaFolha(nivel)) {
    for (const m of modulosDaAcao(modulo)) {
      if (!(await podeNoModulo(ctx, m, nivel))) continue;
      const recusa = await recusaDaFolha(ctx, m);
      if (recusa) return erro(recusa);
    }
  }
  return SEM_PERMISSAO;
}

export const texto = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const marcado = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";

export const erro = (t: string): EstadoDoDp2 => ({ ok: false, texto: t });
export const SEM_PERMISSAO = erro("Sem permissão para isto no DP.");

/** A empresa do escritório, dentro da faixa da empresa em foco; o texto da recusa, se não. */
export async function empresaDoEscritorio(a: Acesso, companyId: string): Promise<string | null> {
  if (!companyId) return "Escolha a empresa.";
  const empresa = await getPrisma().company.findFirst({ where: { id: companyId, tenantId: a.tenantId }, select: { id: true } });
  if (!empresa) return "Empresa não encontrada.";
  return recusaDoDp2(a.ctx, [companyId]);
}

/** A competência do escritório, dentro da faixa da empresa em foco. */
export async function competenciaEditavel(a: Acesso, competenciaId: string) {
  const comp = await getPrisma().dp2Competencia.findFirst({ where: { id: competenciaId, tenantId: a.tenantId } });
  if (!comp) return { erro: "Competência não encontrada." } as const;
  const foraDoFoco = await recusaDoDp2(a.ctx, [comp.companyId]);
  if (foraDoFoco) return { erro: foraDoFoco } as const;
  return { comp } as const;
}

export function revalidarCompetencia(id?: string) {
  revalidatePath("/dp2");
  revalidatePath("/dp2/competencia");
  revalidatePath("/dp2/decimo-terceiro");
  if (id) revalidatePath(`/dp2/competencia/${id}`);
}
