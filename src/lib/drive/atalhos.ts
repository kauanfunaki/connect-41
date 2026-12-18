// Os atalhos do início dos Arquivos (18/12/2026, MEL-1477, decisão H1): as
// pastas (e empresas) que a pessoa fixou e as últimas pastas que ela abriu,
// em duas faixas em cima da lista de empresas — o "Acesso rápido" do Windows.
// Cada pessoa tem as suas, guardadas nas preferências dela
// (`UsuarioPreferencia`, chaves em CHAVES_DE_PREFERENCIA). Aqui fica o que não
// depende de banco: ler o que veio guardado, fixar, desafixar e registrar.

/** Um item fixado: uma pasta ou uma empresa. */
export type Fixada = { tipo: "pasta" | "empresa"; id: string };

/** Uma pasta aberta pela pessoa, com quando. */
export type Recente = { id: string; em: string };

/** Quantas fixadas cabem: a faixa é curta, e fixar tudo é não fixar nada. */
export const MAXIMO_DE_FIXADAS = 12;
/** Quantas pastas abertas a faixa lembra. */
export const MAXIMO_DE_RECENTES = 8;

const ehId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 191;

/** As fixadas guardadas, conferidas (o valor volta do banco como JSON qualquer): sem repetir, até o máximo. */
export function lerFixadas(valor: unknown): Fixada[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const saida: Fixada[] = [];
  for (const v of valor as { tipo?: unknown; id?: unknown }[]) {
    if (!v || (v.tipo !== "pasta" && v.tipo !== "empresa") || !ehId(v.id)) continue;
    const chave = `${v.tipo}:${v.id}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    saida.push({ tipo: v.tipo, id: v.id });
  }
  return saida.slice(0, MAXIMO_DE_FIXADAS);
}

/**
 * Fixa ou desafixa. A nova entra no fim (a faixa fica na ordem em que a pessoa
 * fixou). `cheia`: já há o máximo, e a nova não entra.
 */
export function alternarFixada(lista: readonly Fixada[], item: Fixada, fixar: boolean): { lista: Fixada[]; cheia: boolean } {
  const sem = lista.filter((f) => !(f.tipo === item.tipo && f.id === item.id));
  if (!fixar) return { lista: sem, cheia: false };
  if (sem.length < lista.length) return { lista: [...lista], cheia: false };
  if (lista.length >= MAXIMO_DE_FIXADAS) return { lista: [...lista], cheia: true };
  return { lista: [...lista, { tipo: item.tipo, id: item.id }], cheia: false };
}

/** As abertas guardadas, conferidas: sem repetir, a mais recente primeiro, até o máximo. */
export function lerRecentes(valor: unknown): Recente[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const saida: Recente[] = [];
  for (const v of valor as { id?: unknown; em?: unknown }[]) {
    if (!v || !ehId(v.id) || typeof v.em !== "string" || Number.isNaN(Date.parse(v.em)) || vistas.has(v.id)) continue;
    vistas.add(v.id);
    saida.push({ id: v.id, em: v.em });
  }
  return saida.sort((a, b) => b.em.localeCompare(a.em)).slice(0, MAXIMO_DE_RECENTES);
}

/** Quanto tempo a mesma pasta, já no topo, fica sem regravar: abrir e voltar não escreve no banco a cada clique. */
const SEM_REGRAVAR_MS = 10 * 60_000;

/**
 * A pasta aberta agora vai para o topo, sem repetir, e a mais antiga sai depois
 * do máximo. `null` quando não há o que gravar (a mesma pasta acabou de ser aberta).
 */
export function registrarRecente(lista: readonly Recente[], id: string, agora: Date): Recente[] | null {
  const primeira = lista[0];
  if (primeira?.id === id && agora.getTime() - Date.parse(primeira.em) < SEM_REGRAVAR_MS) return null;
  return [{ id, em: agora.toISOString() }, ...lista.filter((r) => r.id !== id)].slice(0, MAXIMO_DE_RECENTES);
}

/** Um atalho como a faixa mostra, já conferido contra o acesso de quem vê. */
export type AtalhoNaTela = {
  tipo: "pasta" | "empresa";
  id: string;
  /** "Fiscal › 2026 › 12", ou o nome da empresa. */
  titulo: string;
  /** A empresa da pasta ("Pastas do escritório" nas internas); "Empresa" na empresa fixada. */
  onde: string;
  href: string;
  enviados: boolean;
  /** Quando a pessoa abriu (só nas abertas). */
  em: string | null;
};
