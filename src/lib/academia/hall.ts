// O Hall dos campeões (Academia, Fase 2, 11/11/2026 — Controle interno
// funcionalidade-594): quando o mês acaba, o pódio de cada teste (o ranking
// geral, todos os níveis) e a maior evolução da equipe ficam gravados, com o
// prêmio do mês. Gravar (e não recalcular) deixa o Hall igual ao que valeu no
// dia: quem saiu da equipe depois, o texto que o administrador mudou, a
// importação do Hub — nada mexe no que já foi entregue. Puro.

import { PODIO, resultadoEmTexto, type PosicaoNoRanking } from "./ranking";
import { evolucaoEmTexto, numeroDoMesEmTexto, type LinhaDaEvolucao } from "./evolucao";
import { ROTULO_CURTO_DO_TESTE, TESTES, type Teste } from "./regras";

/** A categoria do Hall: um teste (o pódio) ou "evolucao" (a maior evolução do mês). */
export const CATEGORIA_DA_EVOLUCAO = "evolucao";
export type CategoriaDoHall = Teste | typeof CATEGORIA_DA_EVOLUCAO;
export const CATEGORIAS_DO_HALL: readonly CategoriaDoHall[] = [...TESTES, CATEGORIA_DA_EVOLUCAO];
export const ehCategoriaDoHall = (v: unknown): v is CategoriaDoHall => typeof v === "string" && (CATEGORIAS_DO_HALL as readonly string[]).includes(v);
export const ROTULO_DA_CATEGORIA: Record<CategoriaDoHall, string> = { ...ROTULO_CURTO_DO_TESTE, evolucao: "Maior evolução" };

/** Quantos meses encerrados o Hall mostra (e fecha, se ainda não fechou). */
export const MESES_DO_HALL = 12;

export type CampeaoParaGravar = { categoria: CategoriaDoHall; posicao: number; userId: string; teste: Teste; valor: string };

/**
 * Os campeões de um mês: o pódio de cada teste e a maior evolução — entre os
 * primeiros da evolução de cada teste, o de maior percentual (empate, o teste
 * na ordem de `TESTES`).
 */
export function campeoesDoMes(
  rankings: Readonly<Record<Teste, readonly PosicaoNoRanking[]>>,
  evolucoes: Readonly<Record<Teste, readonly LinhaDaEvolucao[]>>,
): CampeaoParaGravar[] {
  const lista: CampeaoParaGravar[] = [];
  for (const teste of TESTES) {
    for (const p of rankings[teste].slice(0, PODIO)) {
      lista.push({ categoria: teste, posicao: p.posicao, userId: p.userId, teste, valor: resultadoEmTexto(teste, p) });
    }
  }
  let maior: { teste: Teste; l: LinhaDaEvolucao } | null = null;
  for (const teste of TESTES) {
    const l = evolucoes[teste][0];
    if (l && (!maior || l.evolucao > maior.l.evolucao)) maior = { teste, l };
  }
  if (maior) {
    const { teste, l } = maior;
    lista.push({
      categoria: CATEGORIA_DA_EVOLUCAO, posicao: 1, userId: l.userId, teste,
      valor: `${evolucaoEmTexto(l.evolucao)} em ${ROTULO_CURTO_DO_TESTE[teste]} (${numeroDoMesEmTexto(teste, l.atual)})`,
    });
  }
  return lista;
}

// ─── A galeria do mês (Ajustes Gerais 7A, MEL-970, 02/12/2026) ───────────────
//
// Alternativa A "Galeria do mês", escolhida pelo Kauan: o mês encerrado mais
// recente em destaque, um cartão-troféu por categoria (o campeão grande, o 2º
// e o 3º embaixo); os meses anteriores recolhidos, com os campeões na linha.

type Colocado = { categoria: CategoriaDoHall; posicao: number };

/** O mês em destaque (o mais recente) e os anteriores, do mais novo para o mais antigo. */
export function galeriaDoHall<M extends { mes: string }>(
  meses: readonly M[],
  /** O mês escolhido no filtro (05/12/2026, MEL-1123); fora do Hall, vale o mais recente. */
  escolhido?: string | null,
): { destaque: M | null; anteriores: M[] } {
  const ordem = [...meses].sort((a, b) => b.mes.localeCompare(a.mes));
  const destaque = ordem.find((m) => m.mes === escolhido) ?? ordem[0] ?? null;
  return { destaque, anteriores: ordem.filter((m) => m !== destaque) };
}

export type CartaoDoTrofeu<C extends Colocado> = { categoria: CategoriaDoHall; principal: C; demais: C[] };

/**
 * Um cartão por categoria, na ordem do Hall (os testes e a maior evolução),
 * só das que têm alguém. O principal é a melhor posição que sobrou — o 1º,
 * ou a própria linha de quem está fora do ranking e vê só as suas.
 */
export function cartoesDoTrofeu<C extends Colocado>(campeoes: readonly C[]): CartaoDoTrofeu<C>[] {
  return CATEGORIAS_DO_HALL.flatMap((categoria) => {
    const [principal, ...demais] = campeoes.filter((c) => c.categoria === categoria).sort((a, b) => a.posicao - b.posicao);
    return principal ? [{ categoria, principal, demais }] : [];
  });
}

/** "Ana, Diego, Fábio" — o primeiro nome dos campeões (1º lugar) de cada categoria, sem repetir. */
export function campeoesNaLinha(campeoes: readonly (Colocado & { nome: string })[]): string {
  const nomes = cartoesDoTrofeu(campeoes)
    .filter((c) => c.principal.posicao === 1)
    .map((c) => c.principal.nome.trim().split(/\s+/)[0] || c.principal.nome);
  return [...new Set(nomes)].join(", ");
}

/**
 * O valor gravado em duas partes, para o cartão: o número grande e o resto.
 * "81 PPM · 98%" → ["81 PPM", "98%"]; "+18% em Digitação (58 PPM)" →
 * ["+18%", "em Digitação (58 PPM)"].
 */
export function partesDoValor(categoria: CategoriaDoHall, valor: string): [string, string | null] {
  const separador = categoria === CATEGORIA_DA_EVOLUCAO ? " em " : " · ";
  const i = valor.indexOf(separador);
  if (i < 0) return [valor, null];
  return [valor.slice(0, i), categoria === CATEGORIA_DA_EVOLUCAO ? valor.slice(i + 1) : valor.slice(i + separador.length)];
}
