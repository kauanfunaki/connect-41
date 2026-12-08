// A origem do chamado (07/12/2026, MIG-1189): "hub" no chamado trazido do Hub
// por scripts/chamados/migrar-do-hub.ts, nula no aberto no Connect. Pequeno e
// sem dependência, porque a lista e o filtro (no navegador) também usam.

/** A origem gravada no chamado trazido do Hub. */
export const ORIGEM_DO_HUB = "hub";
/** O id gravado no lugar do usuário quando a pessoa do Hub não tem usuário no Connect. */
export const PREFIXO_DA_PESSOA = "hub:";

export const ehPessoaDoHub = (id: string) => id.startsWith(PREFIXO_DA_PESSOA);

/** O rótulo da origem, para a marca da lista e o dado do detalhe. Nulo no aberto no Connect. */
export function rotuloDaOrigem(origin: string | null | undefined): string | null {
  return origin === ORIGEM_DO_HUB ? "Hub" : null;
}

/** As opções do filtro "Origem" da lista: só o Hub, por ora. */
export const ORIGENS_DO_FILTRO = [{ value: ORIGEM_DO_HUB, label: "Hub" }];
export const ehOrigemDoFiltro = (v: unknown): v is typeof ORIGEM_DO_HUB => v === ORIGEM_DO_HUB;

/**
 * As pessoas do Hub sem usuário no Connect que aparecem no chamado
 * (`originPeople`: "hub:<id>" → nome), na forma da lista de usuários da tela:
 * a tela junta as duas e o nome sai igual ao de quem tem usuário.
 */
export function pessoasDaOrigem(originPeople: unknown): { id: string; name: string }[] {
  if (typeof originPeople !== "object" || originPeople === null || Array.isArray(originPeople)) return [];
  return Object.entries(originPeople as Record<string, unknown>).flatMap(([id, nome]) =>
    ehPessoaDoHub(id) && typeof nome === "string" && nome.trim() ? [{ id, name: nome.trim() }] : []
  );
}
