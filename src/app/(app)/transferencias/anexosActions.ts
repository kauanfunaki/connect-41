"use server";

// Os documentos da transferência (17/12/2026, FUN-1421). O envio do
// computador é por rota (src/app/api/transferencias/[id]/anexos), com progresso.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { getPrisma } from "@/lib/prisma";
import { arquivosParaATransferencia } from "@/lib/transferencias/anexos";
import { anexarNaTransferencia, marcarComoContrato, tirarDaTransferencia } from "@/lib/transferencias/anexar";
import { MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA, type ArquivoEscolhido } from "@/lib/transferencias/anexosNaTela";

type Resultado = { ok: true } | { ok: false; erro: string };

export async function buscarArquivosParaATransferencia(companyId: string, termo: string): Promise<ArquivoEscolhido[]> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId || typeof companyId !== "string" || typeof termo !== "string") return [];
  const empresa = await getPrisma().company.findFirst({ where: { id: companyId, ...(await scopedCompanyWhere(ctx)) }, select: { id: true } });
  return empresa ? arquivosParaATransferencia(ctx, empresa.id, termo) : [];
}

export async function anexarDosArquivos(handoffId: string, ids: string[]): Promise<Resultado> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, erro: "Não autenticado." };
  const escolhidos = (Array.isArray(ids) ? ids : []).filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA);
  try {
    const r = await anexarNaTransferencia(ctx, String(handoffId), { enviados: [], dosArquivos: escolhidos });
    if (!r.ok) return { ok: false, erro: r.erro };
  } catch (err) {
    console.error("[anexarDosArquivos]", err);
    return { ok: false, erro: "Não foi possível anexar. Tente de novo." };
  }
  revalidatePath(`/transferencias/${handoffId}`);
  return { ok: true };
}

export async function marcarAnexoComoContrato(anexoId: string): Promise<Resultado> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, erro: "Não autenticado." };
  const r = await marcarComoContrato(ctx, String(anexoId));
  if (!r.ok) return { ok: false, erro: r.erro };
  revalidatePath(`/transferencias/${r.handoffId}`);
  return { ok: true };
}

export async function tirarAnexoDaTransferencia(anexoId: string): Promise<Resultado> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, erro: "Não autenticado." };
  const r = await tirarDaTransferencia(ctx, String(anexoId));
  if (!r.ok) return { ok: false, erro: r.erro };
  revalidatePath(`/transferencias/${r.handoffId}`);
  return { ok: true };
}
