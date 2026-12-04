"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import type { ActionState } from "@/lib/actionState";
import { podeConfigurarMenuGeral } from "@/lib/menuGeral";
import { getTenantModuleStates } from "@/lib/modules";
import { MODULOS_DO_MENU_GERAL } from "@/lib/module-catalog";
import { setoresDoFoco } from "@/lib/empresas/foco";
import { ROTULO_DA_TELA_QUE_TROCA, definirTroca, ehTelaQueTroca, gravarTrocas, lerTrocas } from "@/lib/setores/regrasDoSetor";

// As regras do setor (04/12/2026, MEL-1063): as trocas de tela do Geral e a
// chave "Trabalhar numa empresa por vez". Quem muda é quem configura o menu
// dos setores (Administrador e Super Admin, fora do somente leitura). As
// actions recebem o id do setor, conferido no escritório de quem pede.

const SEM_PERMISSAO = "Só o Administrador ou o Super Admin muda as regras do setor.";
const ERRO_AO_SALVAR = "Não foi possível salvar a regra do setor. Tente de novo.";

async function setorDoEscritorio(tenantId: string, sectorId: string) {
  if (!sectorId) return null;
  return getPrisma().sector.findFirst({ where: { id: sectorId, tenantId }, select: { id: true, code: true, label: true, screenSwaps: true } });
}

/** Põe `modulo` no lugar da tela do Geral no setor, ou tira a troca (`null`). */
export async function definirTrocaDoSetor(sectorId: string, tela: string, modulo: string | null): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  if (!podeConfigurarMenuGeral(ctx)) return { error: SEM_PERMISSAO };
  if (!ehTelaQueTroca(tela)) return { error: "Essa tela do Geral não troca." };

  let setor;
  try {
    setor = await setorDoEscritorio(ctx.tenantId, sectorId);
  } catch (err) {
    console.error("[definirTrocaDoSetor]", err);
    return { error: ERRO_AO_SALVAR };
  }
  if (!setor) return { error: "Setor não encontrado neste escritório." };

  // A tela no lugar tem de ser uma tela ligada do próprio setor, e não outra do Geral.
  let rotuloDoModulo: string | null = null;
  if (modulo !== null) {
    const estados = await getTenantModuleStates(ctx.tenantId);
    const doSetor = estados.find((m) => m.code === modulo && m.enabled && m.sectorCodes.includes(setor.code) && !MODULOS_DO_MENU_GERAL.has(m.code));
    if (!doSetor) return { error: "Escolha uma tela ligada deste setor." };
    rotuloDoModulo = doSetor.label;
  }

  try {
    const novo = definirTroca(lerTrocas(setor.screenSwaps), setor.code, tela, modulo);
    await getPrisma().sector.update({ where: { id: setor.id }, data: { screenSwaps: gravarTrocas(novo) } });
  } catch (err) {
    console.error("[definirTrocaDoSetor]", err);
    return { error: ERRO_AO_SALVAR };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "sector.update",
    entityType: "Sector",
    entityId: setor.id,
    metadata: { setor: setor.label, regra: `${ROTULO_DA_TELA_QUE_TROCA[tela]} abre ${rotuloDoModulo ?? "a tela de sempre"}` },
  });

  revalidatePath("/", "layout");
  return null;
}

/** Volta as trocas do setor às do Connect (apaga a escolha). */
export async function voltarTrocasAoPadrao(sectorId: string): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  if (!podeConfigurarMenuGeral(ctx)) return { error: SEM_PERMISSAO };
  try {
    const setor = await setorDoEscritorio(ctx.tenantId, sectorId);
    if (!setor) return { error: "Setor não encontrado neste escritório." };
    await getPrisma().sector.update({ where: { id: setor.id }, data: { screenSwaps: null } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "sector.update", entityType: "Sector", entityId: setor.id, metadata: { setor: setor.label, regra: "Trocas de tela no padrão do Connect" } });
  } catch (err) {
    console.error("[voltarTrocasAoPadrao]", err);
    return { error: ERRO_AO_SALVAR };
  }
  revalidatePath("/", "layout");
  return null;
}

/**
 * "Trabalhar numa empresa por vez" (29/10/2026), que saiu do Editar setor para
 * as Regras do setor. Só vale nos setores cujas telas seguem o foco.
 */
export async function alternarEmpresaPorVez(sectorId: string, ligado: boolean): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  if (!podeConfigurarMenuGeral(ctx)) return { error: SEM_PERMISSAO };
  try {
    const setor = await setorDoEscritorio(ctx.tenantId, sectorId);
    if (!setor) return { error: "Setor não encontrado neste escritório." };
    if (!setoresDoFoco().has(setor.code)) return { error: "As telas deste setor não mostram uma empresa por vez." };
    await getPrisma().sector.update({ where: { id: setor.id }, data: { companyFocus: ligado } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "sector.update", entityType: "Sector", entityId: setor.id, metadata: { setor: setor.label, regra: ligado ? "Uma empresa por vez" : "Todas as empresas juntas" } });
  } catch (err) {
    console.error("[alternarEmpresaPorVez]", err);
    return { error: ERRO_AO_SALVAR };
  }
  revalidatePath("/", "layout");
  return null;
}
