// A trava de empresa das ações e saídas do DP 2 (06/12/2026, MEL-1142): a faixa
// "Trabalhando em" (`recusaDoFoco`), como antes, e as empresas que o setor de
// quem pede vê no RH (`recusaDoRh`, Setores e módulos › Regras do setor).
// Toda ação, rota e tela do DP 2 que confere a empresa passa por aqui, para a
// regra do setor não valer só no seletor.

import type { AuthContext } from "@/lib/auth/context";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { recusaDoRh } from "@/lib/setores/empresasDoRhServidor";

type Empresas = readonly (string | null | undefined)[] | (() => Promise<readonly (string | null | undefined)[]>);

export async function recusaDoDp2(ctx: AuthContext, empresas: Empresas): Promise<string | null> {
  const lista = typeof empresas === "function" ? await empresas() : empresas;
  return (await recusaDoFoco(ctx, lista)) ?? (await recusaDoRh(ctx, lista));
}
