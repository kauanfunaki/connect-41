"use server";

import { getAuthContext } from "@/lib/auth/context";
import { leitorDeArtigos } from "@/lib/ajuda/acesso";
import { ajudaDaPessoa } from "@/lib/ajuda/acessoServidor";
import { buscarArtigos, type ArtigoAchado } from "@/lib/ajuda/busca";

/**
 * A busca da central no texto dos artigos (BUG-1401). No servidor porque os
 * artigos somam uns 450 KB: no navegador fica só a lista das telas.
 */
export async function buscarArtigosDaAjuda(termo: string): Promise<ArtigoAchado[]> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId || typeof termo !== "string") return [];
  const { abre } = await ajudaDaPessoa(ctx);
  return buscarArtigos(termo.slice(0, 120), leitorDeArtigos(abre));
}
