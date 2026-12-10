// A empresa em foco para as listas de pessoas de Treinamentos e Avaliações
// (09/12/2026, MEL-1280, X13). A regra pura mora em `empresaDaLista.ts`.

import type { AuthContext } from "@/lib/auth/context";
import { lerEmpresaEmFoco } from "@/lib/empresas/focoServidor";
import { empresaEscolhida, type FocoDaLista } from "./empresaDaLista";

/** O foco de quem está logado (ou `null`) e a empresa que a lista usa. */
export async function empresaDaLista(ctx: AuthContext, pedida: string | string[] | undefined): Promise<{ foco: FocoDaLista; companyId: string | null }> {
  const emFoco = await lerEmpresaEmFoco(ctx);
  const foco = emFoco ? { companyId: emFoco.companyId, nome: emFoco.nome } : null;
  return { foco, companyId: empresaEscolhida(pedida, foco) };
}
