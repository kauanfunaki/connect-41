"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { serializeTaskWidgets, type TaskWidgetKey } from "@/lib/taskWidgets";
import type { ActionState } from "@/lib/actionState";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";

// O Meu dia é de cada pessoa, e só dela (09/12/2026, MEL-1282, pedido do
// Kauan): saíram as actions do "Configurar" — o Meu dia de alguém da equipe
// (`salvarMeuDiaDaPessoa`/`restaurarMeuDiaDaPessoa`, do coordenador e do
// admin) e o padrão do setor (`salvarWidgetsSetor`/`restaurarWidgetsSetor`,
// com o cadeado) —, que brigavam com o "Personalizar". A tabela do padrão do
// setor (SectorTaskView) fica no banco, sem leitura nem gravação.

const FALTA_A_MIGRATION =
  "Falta atualizar o banco para guardar o Meu dia de cada pessoa (a migration “meu_dia_por_pessoa”). Até lá vale o padrão.";

/**
 * O Meu dia arrumado na própria tela (07/12/2026, Notion 07/12, ponto 5 · A,
 * MEL-1185): o modo de edição, como o do Início, grava de uma vez o que ficou
 * ligado (blocos e fontes das listas), a ordem dos blocos e as chaves que a
 * tela mostrou. Só o da própria pessoa.
 */
export async function arrumarMeuDia(keys: TaskWidgetKey[], ordem: TaskWidgetKey[], conhecidas: TaskWidgetKey[]): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  // A action recebe o que vier: o que não for lista vira vazio, e chave que
  // não existe cai fora na gravação (`serializeTaskWidgets`).
  const lista = (v: unknown) => (Array.isArray(v) ? (v as TaskWidgetKey[]) : []);
  const widgets = serializeTaskWidgets(lista(keys), { conhecidas: lista(conhecidas), ordem: lista(ordem) });
  try {
    await getPrisma().userTaskView.upsert({
      where: { userId: ctx.userId },
      create: { tenantId: ctx.tenantId, userId: ctx.userId, widgets, updatedById: ctx.userId },
      update: { widgets, updatedById: ctx.userId },
    });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: FALTA_A_MIGRATION };
    console.error("[arrumarMeuDia]", err);
    return { error: "Erro ao salvar o Meu dia." };
  }
  revalidatePath("/tarefas");
  return null;
}

/** Volta o próprio Meu dia ao padrão (o "Restaurar padrão" do modo de edição): apaga a configuração da pessoa. */
export async function restaurarMeuDia(): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  try {
    await getPrisma().userTaskView.deleteMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId } });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return null;
    console.error("[restaurarMeuDia]", err);
    return { error: "Erro ao restaurar o Meu dia." };
  }
  revalidatePath("/tarefas");
  return null;
}
