"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext, isFullWrite, type AuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { confirmarImportacao, descartarImportacao, iniciarImportacao, rodarImportacoesDeContatos } from "@/lib/contatos/acessoriasServidor";

// "Trazer do Acessórias" (16/12/2026, FUN-1372): mexe em centenas de contatos de
// uma vez e usa a integração do escritório, então é do Administrador e do Super
// Admin. A leitura e a gravação correm depois da resposta (`after`), e o relógio
// de ./agendador.ts retoma o que parar no meio.

const CAMINHO = "/contatos/importar";

function pode(ctx: AuthContext): boolean {
  return !!ctx.tenantId && !!ctx.userId && !ctx.subscriptionReadOnly && isFullWrite(ctx.role);
}
const SO_ADMIN = { error: "Só o Administrador ou o Super Admin traz os contatos do Acessórias." };

function seguir() {
  after(() => rodarImportacoesDeContatos().catch((err) => console.error("[contatos/importar]", err instanceof Error ? err.name : "erro")));
}

export async function comecarImportacaoDeContatos(): Promise<{ error: string } | null> {
  const ctx = await getAuthContext();
  if (!pode(ctx)) return SO_ADMIN;
  const r = await iniciarImportacao(ctx.tenantId, ctx.userId!);
  if ("error" in r) return r;
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contact.importar_inicio", entityType: "ContactImport", entityId: r.id, metadata: { origem: "Acessórias" } });
  seguir();
  revalidatePath(CAMINHO);
  return null;
}

export async function confirmarImportacaoDeContatos(id: string, comGenericos: boolean): Promise<{ error: string } | null> {
  const ctx = await getAuthContext();
  if (!pode(ctx)) return SO_ADMIN;
  if (!(await confirmarImportacao(ctx.tenantId, String(id), comGenericos === true))) return { error: "Esta prévia não está mais aberta. Recarregue a página." };
  seguir();
  revalidatePath(CAMINHO);
  return null;
}

export async function descartarImportacaoDeContatos(id: string): Promise<{ error: string } | null> {
  const ctx = await getAuthContext();
  if (!pode(ctx)) return SO_ADMIN;
  if (!(await descartarImportacao(ctx.tenantId, String(id)))) return { error: "Esta importação já está gravando ou já terminou." };
  revalidatePath(CAMINHO);
  return null;
}
