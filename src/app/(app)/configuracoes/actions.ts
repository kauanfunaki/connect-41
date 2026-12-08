"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { revokeAllUserSessions } from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit";
import { lerExpediente } from "@/lib/agendaExpediente";
import { unlinkAccount } from "@/lib/github/conta";
import { corCanonica } from "@/lib/aparencia/cores";
import { motivoDaCorRecusada } from "@/lib/aparencia/paletas";
import { lerAniversario } from "@/lib/home/ocasioes";

// Conta do próprio usuário. Tudo aqui é escopado a ctx.userId — nunca a um id
// vindo do formulário — então SECTOR_USER e READONLY também podem usar: não é
// gerenciamento de usuários (isso é /admin/usuarios), é a própria conta.

export type PerfilState = { error: string } | { success: true } | null;

export async function atualizarMeuPerfil(_prev: PerfilState, form: FormData): Promise<PerfilState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };

  const name = (form.get("name") as string)?.trim();
  if (!name) return { error: "Nome é obrigatório." };
  if (name.length > 120) return { error: "Nome muito longo (máximo 120 caracteres)." };

  try {
    const prisma = getPrisma();
    await prisma.user.update({ where: { id: ctx.userId }, data: { name } });
  } catch (err) {
    console.error("[atualizarMeuPerfil]", err);
    return { error: "Erro ao salvar o perfil. Tente novamente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "user.self_update",
    entityType: "User",
    entityId: ctx.userId,
    metadata: { name },
  });

  // O nome aparece no cabeçalho (ProfileMenu), montado no layout — sem
  // revalidar a raiz do grupo o menu continuaria com o nome antigo.
  revalidatePath("/", "layout");
  return { success: true };
}

export type ExpedienteState = { error: string } | { success: true } | null;

// Horário da grade da Agenda da própria pessoa (05/10/2026). "Usar o do
// escritório" apaga a linha em vez de copiar o horário atual: assim, quando o
// administrador muda o do escritório, quem segue o padrão acompanha.
export async function salvarMeuExpediente(_prev: ExpedienteState, form: FormData): Promise<ExpedienteState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };

  const prisma = getPrisma();
  const chave = { userId: ctx.userId, tenantId: ctx.tenantId };

  if (form.get("modo") !== "proprio") {
    try {
      await prisma.userAgendaConfig.deleteMany({ where: chave });
    } catch (err) {
      console.error("[salvarMeuExpediente]", err);
      return { error: "Erro ao salvar o horário da Agenda. Tente novamente." };
    }
    await logAudit({ ...chave, action: "user.agenda_update", entityType: "User", entityId: ctx.userId, metadata: { modo: "escritorio" } });
    revalidatePath("/configuracoes");
    revalidatePath("/agenda");
    return { success: true };
  }

  const lido = lerExpediente(form.get("inicio"), form.get("fim"));
  if (!lido.ok) return { error: lido.erro };
  const { inicio, fim } = lido.expediente;

  try {
    await prisma.userAgendaConfig.upsert({
      where: { userId_tenantId: chave },
      create: { ...chave, inicioHora: inicio, fimHora: fim },
      update: { inicioHora: inicio, fimHora: fim },
    });
  } catch (err) {
    console.error("[salvarMeuExpediente]", err);
    return { error: "Erro ao salvar o horário da Agenda. Tente novamente." };
  }

  await logAudit({ ...chave, action: "user.agenda_update", entityType: "User", entityId: ctx.userId, metadata: { modo: "proprio", inicio, fim } });
  revalidatePath("/configuracoes");
  revalidatePath("/agenda");
  return { success: true };
}

// Sucesso aqui derruba a sessão: `revokeAllUserSessions` invalida todos os
// refresh tokens, inclusive o deste navegador (o cookie de refresh tem path
// /api/auth, então esta action não tem como reconhecer e poupar a sessão
// atual). O formulário trata `loggedOut` chamando /api/auth/logout e mandando
// pro login, em vez de deixar o usuário descobrir sozinho daqui a 15min.
export type TrocaSenhaState = { error: string } | { loggedOut: true } | null;

export async function alterarMinhaSenha(_prev: TrocaSenhaState, form: FormData): Promise<TrocaSenhaState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };

  const currentPassword = (form.get("currentPassword") as string) ?? "";
  const newPassword = (form.get("newPassword") as string) ?? "";
  const confirmPassword = (form.get("confirmPassword") as string) ?? "";

  if (!currentPassword) return { error: "Informe a senha atual." };
  if (newPassword.length < 8) return { error: "A nova senha deve ter ao menos 8 caracteres." };
  if (newPassword !== confirmPassword) return { error: "A confirmação não confere com a nova senha." };
  if (newPassword === currentPassword) return { error: "A nova senha precisa ser diferente da atual." };

  const prisma = getPrisma();
  const user = await prisma.user.findFirst({
    where: { id: ctx.userId, tenantId: ctx.tenantId },
    select: { passwordHash: true },
  });
  if (!user) return { error: "Usuário não encontrado." };

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) return { error: "Senha atual incorreta." };

  try {
    await prisma.user.update({
      where: { id: ctx.userId },
      data: { passwordHash: await hashPassword(newPassword) },
    });
  } catch (err) {
    console.error("[alterarMinhaSenha]", err);
    return { error: "Erro ao alterar a senha. Tente novamente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "user.password_change",
    entityType: "User",
    entityId: ctx.userId,
  });

  await revokeAllUserSessions(ctx.userId);

  return { loggedOut: true };
}

// Desfaz o vínculo da própria conta GitHub feito em Sua conta (27/10/2026).
// O histórico de contribuições continua; a pessoa só sai do filtro de integrados.
export async function desvincularGithub(): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return;
  await unlinkAccount(ctx);
  revalidatePath("/configuracoes");
}

/**
 * A paleta da pessoa (30/10/2026): a cor de destaque, ou `null` para voltar à
 * do escritório. A cor própria que não daria destaque é recusada aqui, e não
 * só na tela.
 */
export async function salvarMinhaPaleta(cor: string | null): Promise<{ error: string } | { success: true }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };
  let valor: string | null = null;
  if (cor !== null) {
    const motivo = motivoDaCorRecusada(cor);
    if (motivo) return { error: motivo };
    valor = corCanonica(cor);
  }
  await getPrisma().user.updateMany({ where: { id: ctx.userId, tenantId: ctx.tenantId }, data: { accentColor: valor } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "user.paleta_update", entityType: "User", entityId: ctx.userId, metadata: { cor: valor } });
  revalidatePath("/", "layout");
  return { success: true };
}

export type AniversarioState = { error: string } | { success: true } | null;

/**
 * O aniversário da pessoa (07/12/2026, FUN-1066): só dia e mês, para a
 * abertura do dia lembrar. "remover" apaga. A data não vai para o log da
 * auditoria — só que o campo mudou.
 */
export async function salvarMeuAniversario(_prev: AniversarioState, form: FormData): Promise<AniversarioState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };

  let valor: string | null = null;
  if (form.get("remover") !== "1") {
    valor = lerAniversario(form.get("dia"), form.get("mes"));
    if (!valor) return { error: "Escolha o dia e o mês." };
  }

  try {
    await getPrisma().user.updateMany({ where: { id: ctx.userId, tenantId: ctx.tenantId }, data: { birthdayMonthDay: valor } });
  } catch (err) {
    console.error("[salvarMeuAniversario]", err);
    return { error: "Erro ao salvar o aniversário. Tente novamente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "user.self_update",
    entityType: "User",
    entityId: ctx.userId,
    metadata: { campo: "aniversário", removido: valor === null },
  });
  revalidatePath("/configuracoes");
  return { success: true };
}
