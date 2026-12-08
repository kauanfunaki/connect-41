import { notFound, redirect } from "next/navigation";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { hrefDaAbaDosAssuntos } from "@/lib/solicitacoes/listaDosAssuntos";

/**
 * Os assuntos das solicitações viraram a aba "Assuntos das solicitações" do
 * Portal do cliente (07/12/2026, Notion 07/12, ponto 35, MEL-1212, escolha
 * 14 · A). Este endereço fica para os links e favoritos antigos, levando o
 * painel que estava aberto (`?novo=1`, `?editar=`).
 */
export default async function AssuntosPage({ searchParams }: { searchParams: Promise<{ novo?: string; editar?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  redirect(hrefDaAbaDosAssuntos(await searchParams));
}
