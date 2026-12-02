// O Início da Academia como painel pessoal (Ajustes Gerais 7B, MEL-971,
// 02/12/2026 — alternativa A "Painel pessoal + catálogo"): o próximo passo
// sugerido e as conquistas perto de sair. Puro, sem banco: a página junta o
// resumo do mês, o desafio, a meta e os fatos das conquistas e passa para cá.

import { CONQUISTAS, type CodigoDaConquista, type FatosDasConquistas } from "./conquistas";
import type { SituacaoDaMeta } from "./metas";
import { NIVEIS, TESTES, type Nivel, type Teste } from "./regras";

// ─── Próximo passo ───────────────────────────────────────────────────────────

export type EntradaDoProximoPasso = {
  podeFazer: boolean;
  /** `contaHoje`: hoje é dia de trabalho do escritório (no fim de semana e no feriado, o desafio é opcional: soma se feito, não quebra se não; por isso não é o próximo passo sugerido). */
  desafio: { disponivel: boolean; usadoHoje: boolean; contaHoje: boolean };
  testes: Record<Teste, { usadosHoje: readonly Nivel[]; melhor: { nivel: Nivel } | null; posicao: number | null; participantes: number }>;
  /** Há texto ou questão ativa no nível (números e atalhos sempre têm). */
  disponivel: Record<Teste, Record<Nivel, boolean>>;
  meta: { teste: Teste; nivel: Nivel | null; situacao: SituacaoDaMeta } | null;
};

/**
 * - desafio: o desafio do dia ainda não foi feito;
 * - meta: a meta em andamento tem tentativa valendo livre hoje;
 * - estreia: teste sem resultado valendo no mês;
 * - subir: o teste em que a pessoa está mais para baixo no ranking;
 * - treino: tudo o que vale hoje já foi feito.
 */
export type TipoDoProximoPasso = "desafio" | "meta" | "estreia" | "subir" | "treino";

export type ProximoPasso =
  | { tipo: "desafio"; href: string }
  | { tipo: "meta" | "estreia" | "subir"; teste: Teste; nivel: Nivel; posicao: number | null; participantes: number; href: string }
  | { tipo: "treino"; teste: Teste; href: string };

/** Os níveis com a tentativa valendo de hoje livre e com o que servir. */
function niveisLivres(e: EntradaDoProximoPasso, teste: Teste): Nivel[] {
  const usados = e.testes[teste].usadosHoje;
  return NIVEIS.filter((n) => !usados.includes(n) && e.disponivel[teste][n]);
}

/** O nível sugerido: o do melhor do mês, se livre; senão o primeiro livre, do Fácil ao Difícil. */
function nivelSugerido(e: EntradaDoProximoPasso, teste: Teste, livres: Nivel[]): Nivel {
  const doMelhor = e.testes[teste].melhor?.nivel;
  return doMelhor && livres.includes(doMelhor) ? doMelhor : livres[0];
}

const hrefValendo = (teste: Teste, nivel: Nivel) => `/academia/testes/${teste}?modo=valendo&nivel=${nivel}`;

/** Quanto mais perto do fim do ranking, maior; sem posição, zero. */
const alturaNoRanking = (t: { posicao: number | null; participantes: number }) => (t.posicao && t.participantes ? t.posicao / t.participantes : 0);

/**
 * O próximo passo do Início (regra nova da 7B), na ordem:
 * 1. o desafio do dia, se há texto, a tentativa de hoje não foi gasta e hoje
 *    é dia de trabalho — é o que segura a sequência;
 * 2. a meta em andamento, no teste dela (e no nível dela, se tiver), se a
 *    tentativa valendo está livre;
 * 3. o primeiro teste (na ordem das abas) sem resultado valendo no mês —
 *    estrear entra no ranking;
 * 4. o teste com tentativa livre em que a pessoa está mais para baixo no
 *    ranking (posição ÷ participantes); empate, a ordem das abas;
 * 5. tudo feito: o treino livre no teste da meta, ou na digitação.
 * O nível: o do melhor do mês, se livre; senão o primeiro livre, do Fácil ao
 * Difícil. Quem não pode fazer teste (somente leitura) não ganha sugestão.
 */
export function proximoPasso(e: EntradaDoProximoPasso): ProximoPasso | null {
  if (!e.podeFazer) return null;
  if (e.desafio.disponivel && !e.desafio.usadoHoje && e.desafio.contaHoje) return { tipo: "desafio", href: "/academia/desafio" };

  const valendo = (tipo: "meta" | "estreia" | "subir", teste: Teste, nivel: Nivel): ProximoPasso => ({
    tipo, teste, nivel, posicao: e.testes[teste].posicao, participantes: e.testes[teste].participantes, href: hrefValendo(teste, nivel),
  });

  if (e.meta?.situacao === "andamento") {
    const livres = niveisLivres(e, e.meta.teste).filter((n) => !e.meta?.nivel || n === e.meta.nivel);
    if (livres.length) return valendo("meta", e.meta.teste, nivelSugerido(e, e.meta.teste, livres));
  }

  const comLivre = TESTES.map((teste) => ({ teste, livres: niveisLivres(e, teste) })).filter((t) => t.livres.length > 0);
  const estreia = comLivre.find((t) => !e.testes[t.teste].melhor);
  if (estreia) return valendo("estreia", estreia.teste, nivelSugerido(e, estreia.teste, estreia.livres));

  let pior: (typeof comLivre)[number] | null = null;
  for (const t of comLivre) if (!pior || alturaNoRanking(e.testes[t.teste]) > alturaNoRanking(e.testes[pior.teste])) pior = t;
  if (pior) return valendo("subir", pior.teste, nivelSugerido(e, pior.teste, pior.livres));

  const teste = e.meta?.teste ?? "digitacao";
  return { tipo: "treino", teste, href: `/academia/testes/${teste}?modo=treino` };
}

// ─── Conquistas perto de sair ────────────────────────────────────────────────

/** Quantas conquistas "perto de sair" o Início mostra. */
export const CONQUISTAS_PERTO = 3;

type Medida = { grupo: string; unidade: string; alvo: number; atual: (f: FatosDasConquistas, sequenciaAtual: number) => number };

/**
 * As conquistas que têm um número para acompanhar. As de sequência medem a
 * sequência de agora (é ela que chega lá); as outras, o melhor já feito. O
 * grupo põe em fila as do mesmo número: só a primeira que falta aparece.
 */
const MEDIDAS: Partial<Record<CodigoDaConquista, Medida>> = {
  "sequencia-7": { grupo: "sequencia", unidade: "dias", alvo: 7, atual: (_f, s) => s },
  "sequencia-30": { grupo: "sequencia", unidade: "dias", alvo: 30, atual: (_f, s) => s },
  // 7C (FUN-972): depois da de 30, a de 60 e a de 200 dias de trabalho.
  "sequencia-60": { grupo: "sequencia", unidade: "dias", alvo: 60, atual: (_f, s) => s },
  "sequencia-200": { grupo: "sequencia", unidade: "dias", alvo: 200, atual: (_f, s) => s },
  "ppm-40": { grupo: "ppm", unidade: "PPM", alvo: 40, atual: (f) => f.maiorPpm ?? 0 },
  "ppm-60": { grupo: "ppm", unidade: "PPM", alvo: 60, atual: (f) => f.maiorPpm ?? 0 },
  "ppm-80": { grupo: "ppm", unidade: "PPM", alvo: 80, atual: (f) => f.maiorPpm ?? 0 },
  "atalhos-20": { grupo: "atalhos", unidade: "acertos", alvo: 20, atual: (f) => f.maiorAcertoNosAtalhos ?? 0 },
};

export type ConquistaPerto = { codigo: CodigoDaConquista; titulo: string; atual: number; alvo: number; unidade: string; /** De 0 a 100. */ pct: number };

/**
 * As conquistas que faltam e já têm algum progresso, das mais perto para as
 * mais longe (atual ÷ alvo), no máximo `n`. Só as que têm número (sequência,
 * PPM e atalhos); as de sim ou não (pódio, todas certas…) ficam de fora.
 */
export function conquistasPerto(f: FatosDasConquistas, sequenciaAtual: number, n = CONQUISTAS_PERTO): ConquistaPerto[] {
  const grupos = new Set<string>();
  const perto: ConquistaPerto[] = [];
  for (const c of CONQUISTAS) {
    const m = MEDIDAS[c.codigo];
    if (!m || c.tem(f) || grupos.has(m.grupo)) continue;
    grupos.add(m.grupo);
    const atual = Math.max(0, Math.min(m.atual(f, sequenciaAtual), m.alvo));
    if (atual === 0) continue;
    perto.push({ codigo: c.codigo, titulo: c.titulo, atual, alvo: m.alvo, unidade: m.unidade, pct: Math.floor((atual / m.alvo) * 100) });
  }
  return perto.sort((a, b) => b.atual / b.alvo - a.atual / a.alvo).slice(0, n);
}
