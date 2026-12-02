"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { CATEGORIAS, precosParaGravar, tabelaVigente, type CategoriaDeCobranca, type PrecoDigitado } from "@/lib/whatsapp/custos";
import { listarPrecos } from "@/lib/whatsapp/custos-dados";

export type PrecosState = { error: string } | { success: true; mudaram: number } | null;

/**
 * Salva a tabela de preço por mensagem do escritório (02/12/2026, FUN-966).
 *
 * Cada categoria que mudou ganha uma linha nova, vigente a partir de agora: o
 * que já saiu no mês segue com o preço de quando saiu. Só administrador, como
 * as conexões de WhatsApp.
 */
export async function salvarPrecosDoWhatsapp(_prev: PrecosState, form: FormData): Promise<PrecosState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para configurar o WhatsApp." };

  const precos = await listarPrecos(ctx.tenantId);
  if (precos === null) return { error: "A tabela de preço ainda não existe no banco: falta rodar a atualização do Connect." };

  const agora = new Date();
  const digitado: Partial<Record<CategoriaDeCobranca, PrecoDigitado>> = {};
  for (const { chave } of CATEGORIAS) {
    digitado[chave] = { dentro: String(form.get(`${chave}.dentro`) ?? ""), fora: String(form.get(`${chave}.fora`) ?? "") };
  }
  const r = precosParaGravar(tabelaVigente(precos, agora), digitado);
  if (!r.ok) return { error: r.erro };
  if (r.novas.length === 0) return { success: true, mudaram: 0 };

  await getPrisma().whatsappPreco.createMany({
    data: r.novas.map((n) => ({
      tenantId: ctx.tenantId!,
      categoria: n.categoria,
      dentroDaJanela: n.dentroDaJanela.toFixed(4),
      foraDaJanela: n.foraDaJanela.toFixed(4),
      vigenteDesde: agora,
    })),
  });

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "integration.whatsapp_precos",
    entityType: "Tenant",
    entityId: ctx.tenantId,
    metadata: { precos: r.novas },
  });

  revalidatePath("/admin/whatsapp");
  revalidatePath("/admin/whatsapp/[id]", "page");
  return { success: true, mudaram: r.novas.length };
}
