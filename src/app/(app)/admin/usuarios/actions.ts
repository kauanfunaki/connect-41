"use server";

import { redirect } from "next/navigation";
import { temSetorDeOrigem } from "@/lib/auth/setorDeOrigem";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import type { UserRole } from "@/generated/prisma/enums";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { assignableRoles } from "@/lib/roles";
import { hashPassword } from "@/lib/auth/password";
import { reissueAccessTokenForSelf, revokeAllUserSessions } from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { canAddUser } from "@/lib/subscriptions";
import { destinoDepoisDoUsuario } from "@/lib/pessoas/acessoDaPessoa";

export type UsuarioState = { error: string } | null;

/**
 * O setor de origem do formulário (02/12/2026, Ajustes Gerais 6D): obrigatório
 * para o Administrador e o Super Admin, e precisa ser um setor ativo do
 * escritório; para os outros papéis, nulo (eles não usam).
 */
async function lerSetorDeOrigem(tenantId: string, role: UserRole, form: FormData): Promise<{ codigo: string | null } | { error: string }> {
  if (!temSetorDeOrigem(role)) return { codigo: null };
  const codigo = String(form.get("originSectorCode") ?? "").trim();
  if (!codigo) return { error: "Escolha o setor de origem: Administrador e Super Admin enviam transferências e chamados por ele." };
  const setor = await getPrisma().sector.findFirst({ where: { tenantId, code: codigo, active: true }, select: { code: true } });
  if (!setor) return { error: "Setor de origem inválido." };
  return { codigo: setor.code };
}

export async function criarUsuario(
  _prev: UsuarioState,
  form: FormData
): Promise<UsuarioState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para gerenciar usuários." };

  const name = (form.get("name") as string)?.trim();
  const email = (form.get("email") as string)?.trim().toLowerCase();
  const password = (form.get("password") as string) ?? "";
  const role = form.get("role") as UserRole;
  const sectors = (form.getAll("sectors") as string[]).filter(Boolean);
  const origem = await lerSetorDeOrigem(ctx.tenantId, role, form);
  // Criado pela aba Acesso da ficha (lote 8, 28/10/2026): a conta já nasce
  // ligada à pessoa, e o formulário volta para a ficha.
  const personId = (form.get("personId") as string | null)?.trim() || null;
  const destino = destinoDepoisDoUsuario(form.get("voltarPara"));

  if (!name) return { error: "Nome é obrigatório" };
  if (!email) return { error: "E-mail é obrigatório" };
  if (password.length < 8) return { error: "Senha deve ter ao menos 8 caracteres" };
  if (!assignableRoles(ctx.role).includes(role)) return { error: "Papel inválido." };
  if ("error" in origem) return origem;

  const seatCheck = await canAddUser(ctx.tenantId);
  if (!seatCheck.allowed) return { error: seatCheck.reason! };

  const prisma = getPrisma();
  let id: string;

  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        tenantId: ctx.tenantId,
        name,
        email,
        passwordHash,
        role,
        originSectorCode: origem.codigo,
        sectors: { create: sectors.map((s) => ({ sectorCode: s })) },
      },
    });
    id = user.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe um usuário com este e-mail." };
    console.error("[criarUsuario]", err);
    return { error: "Erro ao criar usuário. Tente novamente." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "user.create", entityType: "User", entityId: id, metadata: { name, email, role } });

  // Só liga o colaborador interno ainda sem conta, deste escritório. Se não
  // ligar (outra pessoa pegou a vaga no meio), a conta fica criada e a aba
  // mostra o seletor de conta existente.
  if (personId) {
    const ligadas = await prisma.person.updateMany({
      where: { id: personId, tenantId: ctx.tenantId, isInternal: true, linkedUserId: null },
      data: { linkedUserId: id },
    });
    if (ligadas.count > 0) {
      await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "person.link_user", entityType: "Person", entityId: personId, metadata: { userId: id } });
    }
    revalidatePath(`/pessoas/${personId}`);
  }

  revalidatePath("/admin/usuarios");
  // Criou → volta pra lista (ou para a ficha da pessoa). Ir pra tela de edição
  // do recém-criado confundia (parecia que o cadastro não tinha terminado).
  redirect(destino);
}

export async function atualizarUsuario(
  _prev: UsuarioState,
  form: FormData
): Promise<UsuarioState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para gerenciar usuários." };

  const id = form.get("id") as string;
  const name = (form.get("name") as string)?.trim();
  const email = (form.get("email") as string)?.trim().toLowerCase();
  const password = (form.get("password") as string) ?? "";
  const role = form.get("role") as UserRole;
  const sectors = (form.getAll("sectors") as string[]).filter(Boolean);
  const active = form.get("active") === "on";
  const destino = destinoDepoisDoUsuario(form.get("voltarPara"));
  const origem = await lerSetorDeOrigem(ctx.tenantId, role, form);

  if (!name) return { error: "Nome é obrigatório" };
  if (!email) return { error: "E-mail é obrigatório" };
  if (!assignableRoles(ctx.role).includes(role)) return { error: "Papel inválido." };
  if ("error" in origem) return origem;
  if (id === ctx.userId && !active) {
    return { error: "Você não pode desativar sua própria conta." };
  }

  const prisma = getPrisma();

  // O usuário técnico "Integração" (FUN-1217) não se edita: não é uma pessoa.
  const existing = await prisma.user.findFirst({ where: { id, tenantId: ctx.tenantId, technical: false }, include: { sectors: { select: { sectorCode: true } } } });
  if (!existing) return { error: "Usuário não encontrado." };
  if (existing.role === "SUPER_ADMIN" && ctx.role !== "SUPER_ADMIN") {
    return { error: "Apenas Super Admin pode editar outro Super Admin." };
  }
  if (id === ctx.userId && role !== existing.role) {
    return { error: "Você não pode alterar seu próprio papel." };
  }

  try {
    const passwordHash = password ? await hashPassword(password) : undefined;
    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: {
          name,
          email,
          role,
          active,
          originSectorCode: origem.codigo,
          ...(passwordHash ? { passwordHash } : {}),
        },
      }),
      prisma.userSector.deleteMany({ where: { userId: id } }),
      ...(sectors.length > 0
        ? [prisma.userSector.createMany({ data: sectors.map((s) => ({ userId: id, sectorCode: s })) })]
        : []),
    ]);
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe um usuário com este e-mail." };
    console.error("[atualizarUsuario]", err);
    return { error: "Erro ao atualizar usuário." };
  }

  // O antes e o depois (05/12/2026, FUN-1111): até aqui a linha guardava só o
  // valor novo, sem o papel de antes e sem os setores — justo o que uma
  // mudança de permissão precisa mostrar. Só os campos que mudaram.
  const antes = {
    name: existing.name,
    email: existing.email,
    role: existing.role,
    active: existing.active,
    setores: existing.sectors.map((s) => s.sectorCode).sort(),
    setorDeOrigem: existing.originSectorCode ?? null,
  };
  const depois = { name, email, role, active, setores: [...sectors].sort(), setorDeOrigem: origem.codigo ?? null };
  const mudou = (Object.keys(antes) as (keyof typeof antes)[]).filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(depois[k]));
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "user.update",
    entityType: "User",
    entityId: id,
    metadata: { name, antes: Object.fromEntries(mudou.map((k) => [k, antes[k]])), depois: Object.fromEntries(mudou.map((k) => [k, depois[k]])) },
  });
  // A senha definida por quem administra ganha linha própria: a de cima não diz.
  if (password.length > 0) {
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "user.password_set", entityType: "User", entityId: id, metadata: { name } });
  }

  // Trocar senha ou desativar a conta encerra as sessões abertas do usuário.
  if (password.length > 0 || !active) {
    await revokeAllUserSessions(id);
  } else if (id === ctx.userId && existing.originSectorCode !== origem.codigo) {
    // O setor de origem viaja no token (Ajustes Gerais 6D): quem muda o
    // próprio vê valer já; o dos outros entra no próximo refresh (até 15 min).
    await reissueAccessTokenForSelf(id);
  }

  revalidatePath("/admin/usuarios");
  if (destino !== "/admin/usuarios") revalidatePath(destino.split("?")[0]);
  redirect(destino);
}

export async function alternarAtivoUsuario(id: string, novoStatus: boolean): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) return;
  if (id === ctx.userId && !novoStatus) return;

  const prisma = getPrisma();
  // O usuário técnico "Integração" (FUN-1217) fica inativo: não entra.
  const existing = await prisma.user.findFirst({ where: { id, tenantId: ctx.tenantId, technical: false } });
  if (!existing) return;
  if (existing.role === "SUPER_ADMIN" && ctx.role !== "SUPER_ADMIN") return;

  if (novoStatus && !existing.active) {
    const seatCheck = await canAddUser(ctx.tenantId);
    if (!seatCheck.allowed) return;
  }

  try {
    await prisma.user.update({ where: { id }, data: { active: novoStatus } });
    if (!novoStatus) await revokeAllUserSessions(id);
  } catch (err) {
    console.error("[alternarAtivoUsuario]", err);
    return;
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: novoStatus ? "user.activate" : "user.deactivate",
    entityType: "User",
    entityId: id,
  });

  revalidatePath("/admin/usuarios");
}

export async function alternarAtivoEmMassa(ids: string[], novoStatus: boolean): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role) || ids.length === 0) return;

  const targetIds = ids.filter((id) => id !== ctx.userId || novoStatus);
  if (targetIds.length === 0) return;

  const prisma = getPrisma();
  const where =
    ctx.role === "SUPER_ADMIN"
      ? { id: { in: targetIds }, tenantId: ctx.tenantId, technical: false }
      : { id: { in: targetIds }, tenantId: ctx.tenantId, technical: false, role: { not: "SUPER_ADMIN" as const } };

  await prisma.user.updateMany({ where, data: { active: novoStatus } });

  // Desativar em massa também encerra as sessões dos alvos — só dos usuários deste
  // escritório que o filtro acima alcançou: os ids vêm do pedido, e o
  // RefreshToken não tem tenantId (TES-1028, 04/12/2026).
  if (!novoStatus) {
    const alcancados = await prisma.user.findMany({ where, select: { id: true } });
    await prisma.refreshToken.updateMany({
      where: { userId: { in: alcancados.map((u) => u.id) }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  revalidatePath("/admin/usuarios");
}

export async function atribuirSetorEmMassa(ids: string[], sectorCode: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role) || ids.length === 0 || !sectorCode) return;

  const prisma = getPrisma();
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, tenantId: ctx.tenantId, technical: false },
    select: { id: true },
  });

  await prisma.userSector.createMany({
    data: users.map((u) => ({ userId: u.id, sectorCode })),
    skipDuplicates: true,
  });

  revalidatePath("/admin/usuarios");
}
