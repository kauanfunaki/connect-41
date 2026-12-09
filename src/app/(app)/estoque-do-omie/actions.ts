"use server";

// Estoque do Omie (03/12/2026, FUN-1001): ler a posição de novo. Só leitura no
// Omie; nada é gravado lá. Quem vê a tela pode pedir (é consulta) — e quem vê
// o relatório "Produtos e estoque" (09/12/2026, MEL-1291), que lê o mesmo
// espelho.
//
// Desde 06/12/2026 (MEL-1145) a leitura roda em segundo plano e grava o
// espelho no banco: o botão pede e volta na hora, a tela mostra "lendo…" com a
// posição anterior e se atualiza quando a leitura termina.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_ESTOQUE_OMIE } from "@/lib/integracoes/omie/estoque";
import { pedirLeituraDoEstoque } from "@/lib/integracoes/omie/estoqueServidor";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";

export async function lerEstoqueDeNovo(companyId: string): Promise<{ success: true; jaLendo: boolean } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado." };
  const pode = (await podeNoModulo(ctx, MODULO_ESTOQUE_OMIE, "ver")) || (await podeNoModulo(ctx, MODULO_DA_TABELA_DINAMICA, "ver"));
  if (!pode) return { error: "O módulo Estoque do Omie não está ligado para você." };
  if (!companyId) return { error: "Escolha a empresa." };
  const r = await pedirLeituraDoEstoque(ctx.tenantId, companyId, "botao");
  if (!r.ok) return { error: r.erro };
  // A leitura segue depois da resposta; o `after` só a mantém à vista do servidor.
  after(() => r.leitura);
  revalidatePath("/estoque-do-omie");
  revalidatePath("/tabela-dinamica/produtos-e-estoque");
  return { success: true, jaLendo: r.jaLendo };
}
