import "server-only";
import type { AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { ABAS_DE_CONTRIBUICOES, type AbaDeContribuicoes } from "./contribuicoes";

/** As abas de Contribuições que a pessoa abre: o módulo de cada uma, como no menu. */
export async function abasVisiveisDeContribuicoes(ctx: AuthContext): Promise<AbaDeContribuicoes[]> {
  const pode = await Promise.all(ABAS_DE_CONTRIBUICOES.map((a) => podeNoModulo(ctx, a.modulo, "ver")));
  return ABAS_DE_CONTRIBUICOES.filter((_, i) => pode[i]).map((a) => a.chave);
}
