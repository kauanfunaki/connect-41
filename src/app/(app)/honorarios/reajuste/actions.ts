"use server";

// O reajuste do ano dos honorários (06/12/2026, MEL-1149): grava o valor novo
// das empresas escolhidas na prévia. O Acessórias recebe pelo "Atualizar" da
// tela Honorários quando o valor começar a valer.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { nomeDeQuemFez, rodarAcao, type ResultadoDaAcao } from "@/lib/honorarios/acesso";
import { pedidoDeReajusteSchema } from "@/lib/honorarios/contrato/reajuste";
import { aplicarReajuste } from "@/lib/honorarios/contrato/servidor";

export async function gravarReajusteDoAno(entrada: unknown): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_honorarios", "agir"))) {
    return { ok: false, erro: "Você não tem permissão para isso em Contratos e honorários." };
  }
  const lido = pedidoDeReajusteSchema.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: "Pedido de reajuste inválido." };
  const pedido = lido.data;
  const r = await rodarAcao(ctx, async () => {
    const { gravados, ignorados } = await aplicarReajuste(await nomeDeQuemFez(ctx), pedido);
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "honorario.contrato.reajuste",
      entityType: "HonorarioContrato",
      entityId: `${pedido.ano}-${String(pedido.mes).padStart(2, "0")}`,
      metadata: { ano: pedido.ano, mes: pedido.mes, percentuais: pedido.percentuais, gravados },
    });
    const parte = gravados === 1 ? "1 reajuste gravado" : `${gravados} reajustes gravados`;
    return ignorados > 0 ? `${parte}; ${ignorados} já estavam reajustados ou mudaram desde a prévia.` : `${parte}.`;
  });
  revalidatePath("/honorarios", "layout");
  return r;
}
