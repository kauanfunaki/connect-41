// A ordem lembrada por pessoa (18/12/2026, MEL-1476, decisão C1): lê a guardada,
// decide com a URL (`resolverOrdem`, regra pura em ./ordem.ts) e grava quando
// a pessoa escolheu outra. Preferência não derruba tela: sem banco, vale a URL.

import type { AuthContext } from "@/lib/auth/context";
import { gravarPreferencia, lerPreferencia, type ChaveDePreferencia } from "@/lib/preferencias/servidor";
import { resolverOrdem, type Ordem } from "./ordem";

export async function ordemLembrada<C extends string>(
  ctx: Pick<AuthContext, "userId" | "tenantId">,
  chave: ChaveDePreferencia,
  colunas: readonly C[],
  params: { ordem?: string | string[]; sentido?: string | string[] }
): Promise<Ordem<C> | null> {
  const { ordem, gravar } = resolverOrdem(colunas, params, await lerPreferencia(ctx, chave));
  if (gravar) await gravarPreferencia(ctx, chave, gravar.valor);
  return ordem;
}
