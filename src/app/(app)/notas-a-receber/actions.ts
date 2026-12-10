"use server";

// Notas a receber (08/12/2026, módulo 5 do plano do BPO): pedir a leitura das
// notas de entrada do Omie de novo, pelo "Atualizar do Omie". Só leitura no
// Omie; nada é gravado lá. Quem vê a tela pode pedir (é consulta), como na
// Produção — e quem vê os relatórios "Compras por categoria" e "Notas de
// compra" (09/12/2026, MEL-1291), que leem o mesmo espelho. A leitura roda em segundo plano e grava o espelho no banco: o botão
// pede e volta na hora, e a tela se relê até a leitura terminar.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_NOTAS_A_RECEBER } from "@/lib/integracoes/omie/recebimentos";
import { pedirLeituraDasNotas } from "@/lib/integracoes/omie/recebimentosServidor";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";

export async function lerNotasDeNovo(companyId: string): Promise<{ success: true; jaLendo: boolean } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado." };
  const pode = (await podeNoModulo(ctx, MODULO_NOTAS_A_RECEBER, "ver")) || (await podeNoModulo(ctx, MODULO_DA_TABELA_DINAMICA, "ver"));
  if (!pode) return { error: "O módulo Notas a receber não está ligado para você." };
  if (!companyId) return { error: "Escolha a empresa." };
  // A conta do Omie é procurada no tenant de quem pede (`contaDaEmpresa`): empresa de outro tenant não tem conta aqui.
  const r = await pedirLeituraDasNotas(ctx.tenantId, companyId, "botao");
  if (!r.ok) return { error: r.erro };
  after(() => r.leitura);
  revalidatePath("/notas-a-receber");
  revalidatePath("/tabela-dinamica/compras-por-categoria");
  revalidatePath("/tabela-dinamica/notas-de-compra");
  return { success: true, jaLendo: r.jaLendo };
}
