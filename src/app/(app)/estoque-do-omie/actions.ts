"use server";

// Estoque do Omie (03/12/2026, FUN-1001): ler a posição de novo. Só leitura no
// Omie; nada é gravado. Quem vê a tela pode pedir (é consulta).

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { formatInstantTime } from "@/lib/format";
import { MODULO_ESTOQUE_OMIE } from "@/lib/integracoes/omie/estoque";
import { posicaoDoEstoque } from "@/lib/integracoes/omie/estoqueServidor";

export async function lerEstoqueDeNovo(companyId: string): Promise<{ success: true } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado." };
  if (!(await podeNoModulo(ctx, MODULO_ESTOQUE_OMIE, "ver"))) return { error: "O módulo Estoque do Omie não está ligado para você." };
  if (!companyId) return { error: "Escolha a empresa." };
  const r = await posicaoDoEstoque(ctx.tenantId, companyId, { deNovo: true });
  if (!r.ok) return { error: r.erro };
  // A guardada voltou: foi lida há menos de um minuto, e o Omie não repete a
  // consulta. A leitura que já estava em andamento conta como lida agora
  // (BUG-1146): o botão espera a mesma em vez de pedir outra.
  if (!r.lidaAgora) {
    const libera = new Date(r.posicao.lidaEm.getTime() + 60_000);
    return { error: `O Omie só responde a mesma consulta depois de um minuto. Tente de novo às ${formatInstantTime(libera, { hour: "2-digit", minute: "2-digit" })}.` };
  }
  revalidatePath("/estoque-do-omie");
  return { success: true };
}
