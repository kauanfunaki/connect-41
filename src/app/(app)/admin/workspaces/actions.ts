"use server";
import { isPrismaUniqueError } from "@/lib/prismaErrors";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarEmpresaDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { getAuthContext } from "@/lib/auth/context";
import { reissueAccessTokenForSelf } from "@/lib/auth/sessions";
import { getAccessibleTenantIds } from "@/lib/auth/tenantAccess";
import { logAudit } from "@/lib/audit";

// A Auditoria dos escritórios (05/12/2026, FUN-1111): criar, dar e tirar acesso
// e trocar de escritório não deixavam rastro. A linha vai para o escritório em
// que a pessoa está e, se for outro, também para o escritório mexido — é lá que
// o administrador procura quem entrou.

/** Os escritórios onde gravar: o atual e o mexido, sem repetir. */
function ondeGravar(atual: string, mexido: string): string[] {
  return [...new Set([atual, mexido])];
}

async function nomeDoEscritorio(id: string): Promise<string | null> {
  const t = await getPrisma().tenant.findUnique({ where: { id }, select: { name: true } }).catch(() => null);
  return t?.name ?? null;
}

async function nomeDoUsuario(id: string): Promise<string | null> {
  const u = await getPrisma().user.findUnique({ where: { id }, select: { name: true } }).catch(() => null);
  return u?.name ?? null;
}

export type WorkspaceState = { error: string } | null;

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

export async function criarWorkspace(_prev: WorkspaceState, form: FormData): Promise<WorkspaceState> {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") return { error: "Sem permissão para criar workspaces." };

  const name = (form.get("name") as string)?.trim();
  const cnpj = (form.get("cnpj") as string)?.trim() || null;

  if (!name) return { error: "Nome é obrigatório" };
  if (!cnpj) return { error: "CNPJ é obrigatório" };

  const prisma = getPrisma();
  const baseSlug = slugify(name) || "workspace";
  let slug = baseSlug;
  let suffix = 1;
  while (await prisma.tenant.findUnique({ where: { slug } })) {
    suffix += 1;
    slug = `${baseSlug}-${suffix}`;
  }

  let id: string;
  try {
    const tenant = await prisma.tenant.create({ data: { name, cnpj, slug } });
    id = tenant.id;
    // Quem cria o workspace já sai com acesso a ele.
    await prisma.userTenantAccess.create({ data: { userId: ctx.userId, tenantId: id } });
    // A empresa do escritório (07/12/2026, MIG-1173, etapa 4 do DP único,
    // decisão 6): por padrão o DP calcula a folha da própria equipe.
    await criarEmpresaDoEscritorio(id, { nome: name, cnpj });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe um workspace com este CNPJ." };
    console.error("[criarWorkspace]", err);
    return { error: "Erro ao criar workspace. Tente novamente." };
  }

  // Sem isto o workspace recém-criado fica inacessível: a concessão está no
  // banco, mas o access token em uso ainda carrega a lista antiga de tenants.
  await reissueAccessTokenForSelf(ctx.userId);
  for (const t of ondeGravar(ctx.tenantId, id)) {
    await logAudit({ tenantId: t, userId: ctx.userId, action: "auth.escritorio.criado", metadata: { escritorio: name, tenantId: id } });
  }

  revalidatePath("/admin/workspaces");
  redirect(`/admin/workspaces/${id}`);
}

export async function concederAcesso(tenantId: string, userId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") return;

  const prisma = getPrisma();
  try {
    await prisma.userTenantAccess.upsert({
      where: { userId_tenantId: { userId, tenantId } },
      create: { userId, tenantId },
      update: {},
    });
  } catch (err) {
    console.error("[concederAcesso]", err);
    return;
  }
  const [escritorio, usuario] = await Promise.all([nomeDoEscritorio(tenantId), nomeDoUsuario(userId)]);
  for (const t of ondeGravar(ctx.tenantId, tenantId)) {
    await logAudit({ tenantId: t, userId: ctx.userId, action: "auth.escritorio.acesso_concedido", metadata: { escritorio, usuario, tenantId, userId } });
  }

  // Concedendo pra si mesmo, o token precisa ser reemitido na hora. Pra outro
  // usuário não dá — o acesso dele entra no próximo refresh (até 15min).
  if (userId === ctx.userId) await reissueAccessTokenForSelf(ctx.userId);

  revalidatePath(`/admin/workspaces/${tenantId}`);
}

export async function revogarAcesso(tenantId: string, userId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") return;

  const prisma = getPrisma();
  try {
    await prisma.userTenantAccess.delete({
      where: { userId_tenantId: { userId, tenantId } },
    });
  } catch (err) {
    console.error("[revogarAcesso]", err);
    return;
  }
  const [escritorio, usuario] = await Promise.all([nomeDoEscritorio(tenantId), nomeDoUsuario(userId)]);
  for (const t of ondeGravar(ctx.tenantId, tenantId)) {
    await logAudit({ tenantId: t, userId: ctx.userId, action: "auth.escritorio.acesso_revogado", metadata: { escritorio, usuario, tenantId, userId } });
  }

  // Revogando o próprio acesso, reemitir também tira o tenant do token — senão
  // ele continuaria autorizando a troca até o access token expirar.
  if (userId === ctx.userId) await reissueAccessTokenForSelf(ctx.userId);

  revalidatePath(`/admin/workspaces/${tenantId}`);
}

/**
 * Registra a troca de escritório de quem tem acesso a mais de um (SUPER_ADMIN).
 * A troca em si é o cookie que o navegador grava (`trocarTenant`); esta ação
 * só confere que o destino está na lista da conta e grava a linha nos dois
 * escritórios, com o "de → para".
 */
export async function registrarTrocaDeEscritorio(tenantId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN" || !tenantId || tenantId === ctx.tenantId) return;
  const acessiveis = await getAccessibleTenantIds(ctx.userId, ctx.role, ctx.homeTenantId);
  if (!acessiveis.includes(tenantId)) return;

  const [de, para] = await Promise.all([nomeDoEscritorio(ctx.tenantId), nomeDoEscritorio(tenantId)]);
  for (const t of ondeGravar(ctx.tenantId, tenantId)) {
    await logAudit({ tenantId: t, userId: ctx.userId, action: "auth.escritorio.troca", metadata: { escritorio: para, de, para } });
  }
}
