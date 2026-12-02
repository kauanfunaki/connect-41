// Quem abre a DRE de caixa — e, pela mesma régua, quem baixa a exportação.
//
// Saiu de dentro de `app/(app)/dre/page.tsx` em 13/10/2026, quando a DRE ganhou
// a exportação no modelo do BPO: a rota do arquivo tem de deixar passar
// exatamente quem a tela deixa, e duas cópias da regra divergem na primeira
// mudança de uma delas.

import type { AuthContext } from "@/lib/auth/context";
import { canActOnSector, canManageSector, canViewSector, podeExportar } from "@/lib/auth/papeis";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";

type Quem = Pick<AuthContext, "tenantId" | "role" | "sectors" | "subscriptionReadOnly">;

/**
 * O DRE nasce como entrega do BPO, mas o gate é o setor que opera o módulo
 * neste tenant — num cliente ele pode ser do Financeiro (ver `setorDoModulo`).
 * Módulo desligado no escritório, DRE fora — como a DRE econômica e as
 * análises (05/10/2026).
 */
async function alcancaADre(ctx: Quem, regua: (ctx: Quem, setores: string[]) => boolean): Promise<boolean> {
  if (!ctx.tenantId) return false;
  const setores = (await setoresDoModulo(ctx.tenantId, "bpo_dre")) ?? ["bpo"];
  if (!regua(ctx, setores)) return false;
  return isModuleEnabled(ctx.tenantId, "bpo_dre");
}

/**
 * Quem abre a tela: a régua de "ver" desde 02/12/2026 (FUN-962) — a Diretoria
 * lê a DRE, sem importar, classificar nem publicar. Era `canActOnSector`, e a
 * Diretoria não abria.
 */
export async function podeAbrirADre(ctx: Quem): Promise<boolean> {
  return alcancaADre(ctx, canViewSector);
}

/**
 * Quem grava na DRE — importar do Omie, classificar, mover categoria, publicar
 * para o cliente: a régua de "agir", a de sempre. A Diretoria e a assinatura em
 * somente leitura ficam de fora.
 */
export async function podeAgirNaDre(ctx: Quem): Promise<boolean> {
  return alcancaADre(ctx, canActOnSector);
}

/** Quem baixa a planilha da DRE: quem vê exporta (`podeExportar`, 02/12/2026). */
export async function podeExportarADre(ctx: Quem): Promise<boolean> {
  return alcancaADre(ctx, podeExportar);
}

/**
 * Quem vê "Visão: Cliente" (16/11/2026, melhoria-718) — a mesma régua de quando
 * ela era a aba "Como o cliente vê" da DRE de caixa: quem abre a DRE de caixa.
 * A competência do cliente pede também a DRE econômica ligada no escritório,
 * que é o que libera a aba Competência no portal.
 */
export async function podeVerComoOCliente(ctx: Quem, regime: "caixa" | "competencia"): Promise<boolean> {
  if (!(await podeAbrirADre(ctx))) return false;
  return regime === "caixa" || isModuleEnabled(ctx.tenantId!, "dre_economica");
}

/**
 * Quem troca o modelo do DRE de uma empresa (21/10/2026): a coordenação do
 * setor que opera a DRE. A troca refaz a classificação da empresa inteira —
 * é decisão de quem responde pelo relatório, como aprovar o orçamento.
 */
export async function podeTrocarOModeloDoDre(ctx: Quem): Promise<boolean> {
  if (!(await podeAgirNaDre(ctx))) return false;
  const setores = (await setoresDoModulo(ctx.tenantId!, "bpo_dre")) ?? ["bpo"];
  return canManageSector(ctx, setores);
}
