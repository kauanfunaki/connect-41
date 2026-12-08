// A lista dos assuntos das solicitações na aba do Portal do cliente (07/12/2026,
// Notion 07/12, ponto 35, MEL-1212): o endereço da aba, a situação do filtro e
// a busca. Puro, sem banco.

/** A aba dos assuntos no Portal do cliente — era a tela /admin/assuntos. */
export const HREF_DOS_ASSUNTOS = "/admin/portal?aba=assuntos";

/** O endereço da aba com o painel de editar aberto num assunto. */
export function hrefDeEditarAssunto(id: string): string {
  return `${HREF_DOS_ASSUNTOS}&editar=${encodeURIComponent(id)}`;
}

/**
 * O endereço antigo (/admin/assuntos, com `?novo=1` ou `?editar=`) na aba
 * nova, levando o painel que estava aberto.
 */
export function hrefDaAbaDosAssuntos(p: { novo?: string | null; editar?: string | null }): string {
  if (p.editar) return hrefDeEditarAssunto(p.editar);
  if (p.novo === "1") return `${HREF_DOS_ASSUNTOS}&novo=1`;
  return HREF_DOS_ASSUNTOS;
}

export type SituacaoDosAssuntos = "ativos" | "inativos" | "todos";

/** Sem `?situacao=`, os ativos — o padrão do filtro, como nos cadastros. */
export function lerSituacaoDosAssuntos(v: string | null | undefined): SituacaoDosAssuntos {
  return v === "inativos" || v === "todos" ? v : "ativos";
}

function normalizar(t: string): string {
  return t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** A busca olha o nome e a explicação do assunto, sem acento nem maiúscula. */
export function filtrarAssuntos<T extends { label: string; description: string | null; active: boolean }>(
  assuntos: T[],
  f: { busca: string; situacao: SituacaoDosAssuntos }
): T[] {
  const termo = normalizar(f.busca);
  return assuntos.filter((a) => {
    if (f.situacao === "ativos" && !a.active) return false;
    if (f.situacao === "inativos" && a.active) return false;
    if (!termo) return true;
    return normalizar(`${a.label} ${a.description ?? ""}`).includes(termo);
  });
}
