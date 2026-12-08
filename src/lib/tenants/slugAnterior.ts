// Os links antigos do slug do tenant (08/12/2026, MIG-1195, decisão 2.5 do
// Kauan). Depois que o `scripts/tenants/unificar-41.ts` troca o slug de um
// escritório, `/carreiras/<antigo>/…` e `/pedido/<antigo>/…` — os links já
// divulgados do portal de vagas e do pedido público — redirecionam (308) para
// o slug de agora, com o resto do caminho e a query.
//
// Como: o script guarda o slug anterior em `tenant_slugs_anteriores`. O layout
// de `/carreiras/[slug]` e o de `/pedido/[slug]`, quando nenhum escritório tem
// o slug pedido, procuram nos anteriores (`slugAnteriorServidor.ts`). O layout
// não recebe o caminho nem a query, então o proxy os passa no cabeçalho
// `CABECALHO_DO_CAMINHO` — só no endereço do Connect; no endereço próprio do 41
// Carreiras os caminhos não levam o slug, e nada redireciona.
//
// Puro, sem banco: o proxy também importa.

/** Onde o slug aparece no caminho público: o portal de vagas e o pedido público do portal do cliente. */
export const PREFIXOS_COM_SLUG = ["carreiras", "pedido"] as const;
export type PrefixoComSlug = (typeof PREFIXOS_COM_SLUG)[number];

/** O cabeçalho em que o proxy passa o caminho e a query do pedido aos layouts. Vindo do navegador, o proxy apaga. */
export const CABECALHO_DO_CAMINHO = "x-caminho-publico";

/** O formato do slug de um tenant (o mesmo de `FORMATO_DO_SLUG` do script). */
const FORMATO_DO_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** O caminho leva slug de escritório? É nele que o proxy põe o cabeçalho. */
export function caminhoComSlug(pathname: string): boolean {
  return PREFIXOS_COM_SLUG.some((p) => pathname.startsWith(`/${p}/`));
}

/**
 * Para onde vai o link antigo: o mesmo caminho e a mesma query, com o slug de
 * agora no lugar do antigo. `null` quando o caminho não é do prefixo com esse
 * slug (`/carreiras/antigo-2` não é `/carreiras/antigo`), ou o slug novo está
 * fora do formato — nunca monta endereço para fora do Connect: o destino é
 * sempre um caminho que começa por `/<prefixo>/<slug novo>`.
 */
export function destinoDoSlugAntigo(caminho: string | null | undefined, prefixo: PrefixoComSlug, antigo: string, novo: string): string | null {
  if (!caminho || !FORMATO_DO_SLUG.test(novo)) return null;
  const base = `/${prefixo}/${antigo}`;
  if (!caminho.toLowerCase().startsWith(base.toLowerCase())) return null;
  const resto = caminho.slice(base.length);
  if (resto !== "" && !resto.startsWith("/") && !resto.startsWith("?")) return null;
  if (resto.startsWith("//")) return null;
  return `/${prefixo}/${novo}${resto}`;
}
