"use server";

// Produção do cliente (08/12/2026, FUN-1227): pedir a leitura do Omie de
// novo, pelo "Atualizar do Omie". Só leitura no Omie; nada é gravado lá. Quem
// vê a tela pode pedir (é consulta), como no Estoque do cliente. A leitura
// roda em segundo plano e grava o espelho no banco: o botão pede e volta na
// hora, e a tela se relê até a leitura terminar.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_PRODUCAO_OMIE } from "@/lib/integracoes/omie/producao";
import { pedirLeituraDaProducao } from "@/lib/integracoes/omie/producaoServidor";

export async function lerProducaoDeNovo(companyId: string): Promise<{ success: true; jaLendo: boolean } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado." };
  if (!(await podeNoModulo(ctx, MODULO_PRODUCAO_OMIE, "ver"))) return { error: "O módulo Produção não está ligado para você." };
  if (!companyId) return { error: "Escolha a empresa." };
  // A conta do Omie é procurada no tenant de quem pede (`contaDaEmpresa`): empresa de outro tenant não tem conta aqui.
  const r = await pedirLeituraDaProducao(ctx.tenantId, companyId, "botao");
  if (!r.ok) return { error: r.erro };
  after(() => r.leitura);
  revalidatePath("/producao");
  return { success: true, jaLendo: r.jaLendo };
}
