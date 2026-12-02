"use server";
import { isPrismaMissingTableError, isPrismaUniqueError } from "@/lib/prismaErrors";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import type { Prisma } from "@/generated/prisma/client";
import type { ManagementMode, SubscriptionStatus } from "@/generated/prisma/enums";
import { aparenciaDoFormulario } from "@/lib/aparencia/formulario";
import { FALTA_ATUALIZAR_O_BANCO_DA_APARENCIA } from "@/lib/aparencia/leitura";
import { contabilistaDoFormulario, erroDoContabilista } from "@/lib/empresas/camposSped";

export type TenantState = { error: string } | { success: true } | null;

/**
 * O nome e o CNPJ do escritório — a janela do lápis na capa da Empresa
 * (Ajustes Gerais 6B, 02/12/2026). Até então era um formulário só com o plano
 * e a situação; o plano foi para a seção Assinatura (`atualizarAssinaturaDoTenant`).
 */
export async function atualizarDadosDoTenant(_prev: TenantState, form: FormData): Promise<TenantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para editar dados do tenant." };

  const name = (form.get("name") as string)?.trim();
  const cnpj = (form.get("cnpj") as string)?.trim() || null;
  if (!name) return { error: "Nome é obrigatório" };

  try {
    await getPrisma().tenant.update({ where: { id: ctx.tenantId }, data: { name, cnpj } });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe um tenant com este CNPJ." };
    console.error("[atualizarDadosDoTenant]", err);
    return { error: "Erro ao atualizar dados do tenant." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tenant.update", entityType: "Tenant", entityId: ctx.tenantId, metadata: { name } });
  // O nome do escritório aparece no topo do Connect e na troca de workspace.
  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * O plano e a situação do workspace — a seção Assinatura da Empresa (6B,
 * 02/12/2026). São configuração de plataforma (cobrança, suspensão): só o
 * suporte cross-tenant (SUPER_ADMIN) altera; o ADMIN do próprio tenant não
 * deve poder se reativar. O plano é um dos cadastrados em Planos e vai para a
 * assinatura do escritório (MEL-944): era texto livre no Tenant.plan, que
 * nenhuma tela de cobrança lia. Sem assinatura, ela nasce aqui, como em
 * Assinaturas.
 */
export async function atualizarAssinaturaDoTenant(_prev: TenantState, form: FormData): Promise<TenantState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (ctx.role !== "SUPER_ADMIN") return { error: "Só o Super Admin muda o plano e a situação do workspace." };

  const prisma = getPrisma();
  const data: { plan?: string; active: boolean } = { active: form.get("active") === "on" };
  let trocaDePlano: { id: string; setupFee: Prisma.Decimal; existe: boolean } | null = null;
  const planId = String(form.get("planId") ?? "").trim();
  if (planId) {
    const [plano, assinatura] = await Promise.all([
      prisma.subscriptionPlan.findUnique({ where: { id: planId }, select: { id: true, name: true, setupFee: true } }),
      prisma.subscription.findUnique({ where: { tenantId: ctx.tenantId }, select: { planId: true } }),
    ]);
    if (!plano) return { error: "Plano não encontrado." };
    if (assinatura?.planId !== plano.id) {
      trocaDePlano = { id: plano.id, setupFee: plano.setupFee, existe: Boolean(assinatura) };
      // O Tenant.plan antigo segue o nome do plano: a lista de Workspaces cai nele sem assinatura.
      data.plan = plano.name.slice(0, 40);
    }
  }

  let assinaturaGravada: { status: SubscriptionStatus } | null = null;
  let modo: ManagementMode | null = null;
  try {
    const tenantId = ctx.tenantId;
    if (trocaDePlano) {
      const [tenant, assinatura] = await prisma.$transaction([
        prisma.tenant.update({ where: { id: tenantId }, data, select: { managementMode: true } }),
        prisma.subscription.upsert({
          where: { tenantId },
          create: { tenantId, planId: trocaDePlano.id, setupFeeAmount: trocaDePlano.setupFee },
          update: { planId: trocaDePlano.id },
          select: { status: true },
        }),
      ]);
      assinaturaGravada = assinatura;
      modo = tenant.managementMode;
    } else {
      await prisma.tenant.update({ where: { id: tenantId }, data });
    }
  } catch (err) {
    console.error("[atualizarAssinaturaDoTenant]", err);
    return { error: "Erro ao atualizar a assinatura do workspace." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tenant.update", entityType: "Tenant", entityId: ctx.tenantId, metadata: { active: data.active } });

  if (trocaDePlano && assinaturaGravada) {
    // A mesma linha de Assinaturas: o histórico da assinatura lê o plano, a situação e o modo daqui.
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: trocaDePlano.existe ? "subscription.update" : "subscription.create",
      entityType: "Subscription",
      entityId: ctx.tenantId,
      metadata: { planId: trocaDePlano.id, status: assinaturaGravada.status, managementMode: modo },
    });
    // O plano é o teto dos módulos: o menu de todas as telas muda junto.
    revalidatePath("/", "layout");
  } else {
    revalidatePath("/admin/tenant");
  }
  return { success: true };
}

export type AparenciaState = { error: string } | { success: true } | null;

// A aparência do portal (21/10/2026): a cor principal, as cores dos grupos, o
// logo no menu e a cor também no Connect da equipe. A validação é a mesma da
// tela (`aparenciaDoFormulario`), refeita aqui.
export async function salvarAparencia(_prev: AparenciaState, form: FormData): Promise<AparenciaState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para mudar a aparência do portal." };

  const lida = aparenciaDoFormulario(form);
  if ("erro" in lida) return { error: lida.erro };
  const data = {
    corPrincipal: lida.corPrincipal,
    // `{}` e não null: o Prisma pede `Prisma.JsonNull` para o nulo de JSON, e o vazio diz o mesmo.
    coresDosGrupos: lida.coresDosGrupos,
    coresPorGrupo: lida.coresPorGrupo,
    logoNoPortal: lida.logoNoPortal,
    noConnect: lida.noConnect,
  };

  try {
    await getPrisma().tenantAparencia.upsert({ where: { tenantId: ctx.tenantId }, create: { tenantId: ctx.tenantId, ...data }, update: data });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: FALTA_ATUALIZAR_O_BANCO_DA_APARENCIA };
    console.error("[salvarAparencia]", err);
    return { error: "Erro ao salvar a aparência do portal." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tenant.aparencia.update", entityType: "Tenant", entityId: ctx.tenantId, metadata: data });

  // O layout do portal e o da equipe leem a aparência: os dois de uma vez.
  revalidatePath("/", "layout");
  return { success: true };
}

export type ContabilistaState = { error: string } | { success: true } | null;

// O contabilista padrão do escritório (06/11/2026): já vem preenchido em
// empresa nova. Tudo opcional — salvar vazio apaga o padrão.
export async function salvarContabilistaPadrao(_prev: ContabilistaState, form: FormData): Promise<ContabilistaState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para editar o contabilista padrão." };

  const data = contabilistaDoFormulario(form);
  const erro = erroDoContabilista(data);
  if (erro) return { error: erro };

  try {
    await getPrisma().tenantSpedConfig.upsert({
      where: { tenantId: ctx.tenantId },
      create: { tenantId: ctx.tenantId, ...data },
      update: data,
    });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: "Falta atualizar o banco (migration de 06/11/2026) para salvar o contabilista padrão." };
    console.error("[salvarContabilistaPadrao]", err);
    return { error: "Erro ao salvar o contabilista padrão." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tenant.contabilista.update", entityType: "Tenant", entityId: ctx.tenantId, metadata: { nome: data.contabilistaNome, crc: data.contabilistaCrc } });

  revalidatePath("/admin/tenant");
  revalidatePath("/empresas/nova");
  return { success: true };
}
