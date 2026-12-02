"use server";

// As tags do setor (02/12/2026, melhoria-945): saíram de Configurações
// (/admin/tags) para o Quadro de tarefas do setor, onde são usadas. Mesmas
// regras de antes: cria e edita quem coordena o setor; exclui só o administrador.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { getAuthContext, canManageSector, podeExcluir } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";

export type TagState = { error: string } | null;

const telaDasTags = (sectorCode: string) => `/setor/${sectorCode}/tags`;

/** O setor vem da tela (a tag nasce no setor do Quadro aberto), não do formulário. */
export async function criarTag(sectorCode: string, _prev: TagState, form: FormData): Promise<TagState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };

  const name = (form.get("name") as string)?.trim();
  const color = (form.get("color") as string)?.trim();

  if (!sectorCode) return { error: "Setor é obrigatório" };
  if (!name) return { error: "Nome da tag é obrigatório" };
  if (!canManageSector(ctx, sectorCode)) {
    return { error: "Sem permissão para criar tags neste setor." };
  }

  const prisma = getPrisma();
  try {
    await prisma.tag.create({
      data: { tenantId: ctx.tenantId, sectorCode, name, color: color || "#586577" },
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: `Já existe uma tag "${name}" nesse setor.` };
    }
    console.error("[criarTag]", err);
    return { error: "Erro ao criar tag. Tente novamente." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tag.create", entityType: "Tag", metadata: { sectorCode, name } });

  revalidatePath(telaDasTags(sectorCode));
  redirect(telaDasTags(sectorCode));
}

export async function atualizarTag(_prev: TagState, form: FormData): Promise<TagState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };

  const id = form.get("id") as string;
  const name = (form.get("name") as string)?.trim();
  const color = (form.get("color") as string)?.trim();

  if (!name) return { error: "Nome da tag é obrigatório" };

  const prisma = getPrisma();
  const existing = await prisma.tag.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!existing) return { error: "Tag não encontrada." };
  if (!canManageSector(ctx, existing.sectorCode)) {
    return { error: "Sem permissão para editar tags deste setor." };
  }

  try {
    await prisma.tag.update({ where: { id }, data: { name, color: color || existing.color } });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: `Já existe uma tag "${name}" nesse setor.` };
    }
    console.error("[atualizarTag]", err);
    return { error: "Erro ao atualizar tag." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tag.update", entityType: "Tag", entityId: id, metadata: { name } });

  revalidatePath(telaDasTags(existing.sectorCode));
  redirect(telaDasTags(existing.sectorCode));
}

export async function excluirTag(id: string): Promise<void> {
  const ctx = await getAuthContext();
  // Excluir: só o administrador (13/10/2026). O gestor do setor cria e edita.
  if (!ctx.tenantId || !podeExcluir(ctx)) return;

  const prisma = getPrisma();
  const existing = await prisma.tag.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!existing || !canManageSector(ctx, existing.sectorCode)) return;

  try {
    await prisma.tag.delete({ where: { id } });
  } catch (err) {
    console.error("[excluirTag]", err);
    return;
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "tag.delete", entityType: "Tag", entityId: id, metadata: { name: existing.name } });

  revalidatePath(telaDasTags(existing.sectorCode));
}
