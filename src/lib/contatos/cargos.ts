/**
 * O cargo do contato na empresa (Notion 07/12/2026, ponto 7): uma lista fixa e
 * "Outro", que abre o texto livre. Gravado como texto em
 * `ContactCompany.jobTitle` — o rótulo da lista ou o que a pessoa escreveu —,
 * então o cargo livre de antes da lista continua valendo: na edição, vem como
 * "Outro" com o texto dele. Só regra, sem Prisma.
 */

export const CARGOS_DO_CONTATO = [
  "Proprietário(a)",
  "Sócio(a)",
  "Diretor(a)",
  "Gerente",
  "Coordenador(a)",
  "Supervisor(a)",
  "Analista",
  "Assistente",
  "Auxiliar",
  "Contador(a)",
] as const;

/** O valor do seletor que abre o texto livre. */
export const OUTRO_CARGO = "__outro__";

const DA_LISTA = new Set<string>(CARGOS_DO_CONTATO);

export function cargoDaLista(cargo: string): boolean {
  return DA_LISTA.has(cargo);
}

/** O cargo gravado → o que o formulário mostra: a opção da lista, ou "Outro" com o texto. */
export function cargoNoFormulario(gravado: string | null | undefined): { escolha: string; outro: string } {
  const c = (gravado ?? "").trim();
  if (!c) return { escolha: "", outro: "" };
  return cargoDaLista(c) ? { escolha: c, outro: "" } : { escolha: OUTRO_CARGO, outro: c };
}

/** A volta: a escolha do seletor e o texto de "Outro" → o cargo a gravar. */
export function cargoDoFormulario(escolha: string, outro: string): string {
  return escolha === OUTRO_CARGO ? outro.trim() : escolha.trim();
}
