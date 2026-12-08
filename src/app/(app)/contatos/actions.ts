"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canAct, podeExcluir, SO_ADMIN_EXCLUI, type AuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { lerContato, type ContatoDoFormulario } from "@/lib/contatos/formulario";
import type { ActionState } from "@/lib/actionState";

// Os contatos das empresas, no Geral › Cadastros › Contatos (06/12/2026,
// MEL-1141, alternativa A do Kauan). Todo usuário vê; cadastra e edita quem
// registra atividade (todo perfil menos a Diretoria, que só lê); exclui o
// administrador, como nos outros cadastros. Inativar tira da lista sem apagar.

function podeEditarContatos(ctx: AuthContext): boolean {
  return !!ctx.tenantId && !ctx.subscriptionReadOnly && canAct(ctx.role);
}

/** As empresas do formulário precisam ser deste escritório. */
async function empresasDoEscritorio(tenantId: string, contato: ContatoDoFormulario): Promise<boolean> {
  const ids = contato.vinculos.map((v) => v.companyId);
  const achadas = await getPrisma().company.count({ where: { tenantId, id: { in: ids } } });
  return achadas === ids.length;
}

export async function criarContato(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!podeEditarContatos(ctx)) return { error: "Você não tem permissão para cadastrar contatos." };
  const lido = lerContato(form);
  if ("erro" in lido) return { error: lido.erro };
  const { contato } = lido;
  if (!(await empresasDoEscritorio(ctx.tenantId, contato))) return { error: "Uma das empresas escolhidas não existe mais. Recarregue a página." };

  const criado = await getPrisma().contact.create({
    data: {
      tenantId: ctx.tenantId,
      name: contato.name,
      email: contato.email,
      phone: contato.phone,
      notes: contato.notes,
      companies: { create: contato.vinculos.map((v) => ({ tenantId: ctx.tenantId, companyId: v.companyId, roles: v.roles, jobTitle: v.jobTitle })) },
    },
    select: { id: true },
  });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contact.create", entityType: "Contact", entityId: criado.id, metadata: { name: contato.name, empresas: contato.vinculos.length } });

  revalidatePath("/contatos");
  // O "+ Novo contato" da aba Contatos da ficha (Notion 07/12/2026, ponto 27).
  revalidatePath("/empresas/[id]", "page");
  return null;
}

export async function atualizarContato(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!podeEditarContatos(ctx)) return { error: "Você não tem permissão para editar contatos." };
  const lido = lerContato(form);
  if ("erro" in lido) return { error: lido.erro };
  const { contato } = lido;

  const prisma = getPrisma();
  const existente = await prisma.contact.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true } });
  if (!existente) return { error: "Este contato não existe mais." };
  if (!(await empresasDoEscritorio(ctx.tenantId, contato))) return { error: "Uma das empresas escolhidas não existe mais. Recarregue a página." };

  // As empresas do contato são as do formulário: as que saíram somem, as
  // novas entram e as que ficaram ganham os papéis e o cargo de agora.
  await prisma.$transaction([
    prisma.contact.update({ where: { id }, data: { name: contato.name, email: contato.email, phone: contato.phone, notes: contato.notes } }),
    prisma.contactCompany.deleteMany({ where: { contactId: id, companyId: { notIn: contato.vinculos.map((v) => v.companyId) } } }),
    ...contato.vinculos.map((v) =>
      prisma.contactCompany.upsert({
        where: { contactId_companyId: { contactId: id, companyId: v.companyId } },
        create: { tenantId: ctx.tenantId, contactId: id, companyId: v.companyId, roles: v.roles, jobTitle: v.jobTitle },
        update: { roles: v.roles, jobTitle: v.jobTitle },
      })
    ),
  ]);
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contact.update", entityType: "Contact", entityId: id, metadata: { name: contato.name, empresas: contato.vinculos.length } });

  revalidatePath("/contatos");
  return null;
}

export async function definirAtivoContato(id: string, ativo: boolean): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!podeEditarContatos(ctx)) return { error: "Você não tem permissão para editar contatos." };
  const { count } = await getPrisma().contact.updateMany({ where: { id, tenantId: ctx.tenantId }, data: { active: ativo } });
  if (count === 0) return { error: "Este contato não existe mais." };
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contact.update", entityType: "Contact", entityId: id, metadata: { active: ativo } });
  revalidatePath("/contatos");
  return null;
}

export async function excluirContato(id: string): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !podeExcluir(ctx)) return { error: SO_ADMIN_EXCLUI };
  const prisma = getPrisma();
  const existente = await prisma.contact.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, name: true } });
  if (!existente) return { error: "Este contato não existe mais." };
  // Os vínculos com as empresas saem junto (onDelete: Cascade).
  await prisma.contact.delete({ where: { id } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contact.delete", entityType: "Contact", entityId: id, metadata: { name: existente.name } });
  revalidatePath("/contatos");
  return null;
}
