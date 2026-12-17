// O lado do banco dos links antigos do slug — ver `slugAnterior.ts`.

import { headers } from "next/headers";
import { permanentRedirect } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { CABECALHO_DO_CAMINHO, destinoDoSlugAntigo, type PrefixoComSlug } from "./slugAnterior";

/**
 * O slug de agora do escritório que já teve `slug`. `null` quando um
 * escritório tem esse slug hoje (vale ele), quando o slug nunca foi de
 * ninguém, ou quando o escritório que o teve está desligado.
 */
export async function slugAtualDoAnterior(slug: string): Promise<string | null> {
  const prisma = getPrisma();
  const deAgora = await prisma.tenant.findUnique({ where: { slug }, select: { id: true } });
  if (deAgora) return null;
  const anterior = await prisma.tenantSlugAnterior.findUnique({ where: { slug }, select: { tenantId: true } });
  if (!anterior) return null;
  const tenant = await prisma.tenant.findUnique({ where: { id: anterior.tenantId }, select: { slug: true, active: true } });
  if (!tenant || !tenant.active || tenant.slug === slug) return null;
  return tenant.slug;
}

/**
 * O escritório ativo que tem `slug` hoje ou que já o teve (17/12/2026,
 * MIG-1195). Para o slug que mora fora do Connect — uma variável do EasyPanel,
 * o endereço de um fluxo do n8n, a página de vagas aberta antes da troca: com o
 * antigo, a chamada falhava em silêncio até alguém lembrar de trocá-lo lá.
 */
export async function escritorioPeloSlug(slug: string): Promise<{ id: string; name: string } | null> {
  const ler = (s: string) => getPrisma().tenant.findUnique({ where: { slug: s }, select: { id: true, name: true, active: true } });
  let tenant = await ler(slug);
  if (!tenant) {
    const atual = await slugAtualDoAnterior(slug);
    tenant = atual ? await ler(atual) : null;
  }
  return tenant?.active ? { id: tenant.id, name: tenant.name } : null;
}

/**
 * No layout de `/carreiras/[slug]` e de `/pedido/[slug]`: se o slug pedido é
 * o antigo de um escritório, redireciona (308) para o mesmo caminho com o slug
 * de agora. Sem o cabeçalho do proxy (o endereço próprio do 41 Carreiras), não
 * faz nada: a página segue e responde "não encontrada", como antes.
 */
export async function redirecionarSeSlugAntigo(prefixo: PrefixoComSlug, slug: string): Promise<void> {
  const caminho = (await headers()).get(CABECALHO_DO_CAMINHO);
  if (!caminho) return;
  const novo = await slugAtualDoAnterior(slug);
  if (!novo) return;
  const destino = destinoDoSlugAntigo(caminho, prefixo, slug, novo);
  if (destino) permanentRedirect(destino);
}
