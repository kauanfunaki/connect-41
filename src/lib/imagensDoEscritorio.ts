import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";

// Foto, logo e capa servidas pelo nome do arquivo (05/12/2026, BUG-1101).
//
// `/api/avatars/<userId>.png`, `/api/company-logos/<companyId>.png` e
// `/api/manual-covers/<pageId>.png` liam o arquivo de public/uploads só pelo
// formato do nome: com o id de um usuário, empresa ou página de outro
// escritório, a equipe do A baixava a imagem do B. O nome do arquivo é o id do
// dono; aqui se confere o dono no escritório da sessão.
//
// Só a sessão da equipe chega nessas rotas (o proxy não as abre para o portal
// nem sem login). O portal mostra o logo do escritório por /api/workspace-logos,
// e o 41 Carreiras lê o logo da empresa direto do disco, pela rota pública dele
// (/api/carreiras/logo), que já confere a vaga publicada: nenhum dos dois passa
// por aqui.

export type ImagemDoEscritorio = "avatar" | "empresa" | "capa";

/** O id do dono, pelo nome do arquivo (`<id>.<ext>`), ou null. */
export function donoDoArquivo(nome: string): string | null {
  const m = /^([a-zA-Z0-9-]+)\.(jpg|png|webp)$/.exec(nome);
  return m ? m[1] : null;
}

/** O dono da imagem é do escritório da sessão (ou é a própria pessoa, na foto). */
export async function imagemDoEscritorio(tipo: ImagemDoEscritorio, id: string, ctx: Pick<AuthContext, "tenantId" | "userId">): Promise<boolean> {
  if (!ctx.tenantId || !id) return false;
  const prisma = getPrisma();
  if (tipo === "empresa") return !!(await prisma.company.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true } }));
  if (tipo === "capa") return !!(await prisma.manualPage.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true } }));
  // Foto: a própria, a de quem é do escritório, e a de quem tem acesso a ele
  // (o super admin que visita aparece nas listas do escritório visitado).
  if (id === ctx.userId) return true;
  if (await prisma.user.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true } })) return true;
  return !!(await prisma.userTenantAccess.findUnique({ where: { userId_tenantId: { userId: id, tenantId: ctx.tenantId } }, select: { userId: true } }));
}
