"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { agenteDoCatalogo } from "@/lib/ia/catalogo";

// Os ajustes dos agentes de IA. Vieram de /admin/ia em 08/12/2026 (Notion
// 07/12, ponto 17, tema 18B, MEL-1194), quando a IA passou a morar na tela
// Ceci da Tech: quem abre a tela é o módulo "Ceci" do setor, mas mexer no
// agente continua sendo do Administrador e do Super Admin (`isFullWrite`), como
// era em /admin/ia — teto de gasto é configuração do escritório inteiro.

export type AgenteState = { error: string } | { success: true } | null;

/**
 * Lê um teto do formulário.
 *
 * Vazio é "volta a valer o do catálogo" (nulo); zero é "não gaste nada", que é
 * um valor legítimo e diferente de vazio. Tratar os dois igual — que é o que
 * `Number(x) || null` faria — tiraria do administrador a única forma de parar
 * um agente sem desligá-lo.
 */
function lerTeto(bruto: FormDataEntryValue | null): { ok: true; valor: number | null } | { ok: false } {
  const texto = typeof bruto === "string" ? bruto.trim() : "";
  if (texto === "") return { ok: true, valor: null };
  const n = Number(texto);
  if (!Number.isInteger(n) || n < 0) return { ok: false };
  return { ok: true, valor: n };
}

export async function salvarAgente(_prev: AgenteState, form: FormData): Promise<AgenteState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  // Mesmo critério da chave de IA: quem mexe em teto de gasto administra o
  // tenant inteiro, não um setor.
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para configurar agentes de IA." };

  const agentCode = String(form.get("agentCode") ?? "");
  const def = agenteDoCatalogo(agentCode);
  if (!def) return { error: "Agente desconhecido." };

  const enabled = form.get("enabled") === "on";
  const model = (form.get("model") as string)?.trim() || null;

  const reais = lerTeto(form.get("monthlyCapCents"));
  if (!reais.ok) return { error: "Teto de gasto inválido — use um valor em reais, como 25,00, ou deixe em branco." };
  const chamadas = lerTeto(form.get("monthlyCapCalls"));
  if (!chamadas.ok) return { error: "Teto de chamadas inválido — use um número inteiro, ou deixe em branco." };

  const dados = {
    enabled,
    model,
    monthlyCapCents: reais.valor,
    monthlyCapCalls: chamadas.valor,
  };

  try {
    const prisma = getPrisma();
    await prisma.tenantAgent.upsert({
      where: { tenantId_agentCode: { tenantId: ctx.tenantId, agentCode } },
      create: { tenantId: ctx.tenantId, agentCode, ...dados },
      update: dados,
    });
  } catch (err) {
    console.error("[salvarAgente]", err);
    return { error: "Erro ao salvar a configuração do agente." };
  }

  // Auditado porque mexer no teto é mexer em quanto o cliente pode gastar — e
  // quando a fatura surpreender alguém, a pergunta será quem subiu o teto e
  // quando.
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "tenant.agent.update",
    entityType: "TenantAgent",
    entityId: agentCode,
    metadata: dados,
  });

  revalidatePath("/ceci");
  return { success: true };
}

/**
 * Liga ou desliga o agente pelo interruptor do cartão (04/12/2026, MEL-1064),
 * sem abrir o painel. Mesma permissão e mesma auditoria do `salvarAgente`;
 * grava só o `enabled` — o modelo e os tetos que o cliente já gravou ficam, e
 * quem nunca mexeu continua herdando os do catálogo (a linha nasce com nulos).
 */
export async function definirAgenteLigado(agentCode: string, ligado: boolean): Promise<AgenteState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para configurar agentes de IA." };
  if (typeof agentCode !== "string" || !agenteDoCatalogo(agentCode)) return { error: "Agente desconhecido." };
  // Vem do navegador: só sim ou não.
  if (typeof ligado !== "boolean") return { error: "Valor inválido." };

  try {
    const prisma = getPrisma();
    await prisma.tenantAgent.upsert({
      where: { tenantId_agentCode: { tenantId: ctx.tenantId, agentCode } },
      create: { tenantId: ctx.tenantId, agentCode, enabled: ligado },
      update: { enabled: ligado },
    });
  } catch (err) {
    console.error("[definirAgenteLigado]", err);
    return { error: ligado ? "Erro ao ligar o agente." : "Erro ao desligar o agente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "tenant.agent.update",
    entityType: "TenantAgent",
    entityId: agentCode,
    metadata: { enabled: ligado },
  });

  revalidatePath("/ceci");
  return { success: true };
}

/** Volta o agente ao padrão do catálogo, apagando o override. */
export async function restaurarPadraoDoAgente(agentCode: string): Promise<AgenteState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para configurar agentes de IA." };
  if (!agenteDoCatalogo(agentCode)) return { error: "Agente desconhecido." };

  const prisma = getPrisma();
  await prisma.tenantAgent.deleteMany({ where: { tenantId: ctx.tenantId, agentCode } });

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "tenant.agent.reset",
    entityType: "TenantAgent",
    entityId: agentCode,
  });

  revalidatePath("/ceci");
  return { success: true };
}
