// A busca nos artigos de ajuda (15/12/2026): o que a Ceci da Ajuda lê para
// responder "onde fica" e "como faço" com a tela certa e o passo a passo.
//
// Até aqui ela só via o nome e a descrição de uma linha de cada tela e os
// manuais do escritório, e respondia "não encontrei" para o que a central
// /ajuda já explica (ex.: "onde gero o evento 2399?"). Os artigos são poucos
// (~90, ~450 seções), então a busca é por palavra, em memória, sem embeddings —
// o passo barato antes da FUN-1172 (RAG com revisão humana).
//
// Regra pura, sem banco: quem chama diz quais módulos a pessoa enxerga.

import { ARTIGOS, moduloDoArtigo } from "./artigos";
import type { ArtigoDeAjuda } from "./tipos";
import { EVENTOS_DO_CATALOGO } from "@/app/(app)/dp/esocial/catalogo";
import { casa, ehCodigo, normalizar, termosDaBusca } from "./texto";

export { normalizar, termosDaBusca };

/** Uma seção que a busca pode devolver: a de um artigo ou a de um evento do catálogo do eSocial. */
export type SecaoIndexada = {
  /** A chave do artigo: vira `/ajuda/<chave>`. */
  chave: string;
  /** O módulo que decide quem vê; nulo nas telas gerais. */
  modulo: string | null;
  tela: string;
  secao: string;
  caminho: string | null;
  resumo: string;
  passos: readonly string[];
  dicas: readonly string[];
  /** Montada do código da tela (o catálogo dos não periódicos da aba Gerar), e não do texto do artigo. */
  doCodigo?: true;
};

export type ResultadoDaBusca = {
  tela: string;
  secao: string;
  /** O caminho da tela, para o link; nulo quando a tela não tem rota fixa. */
  caminho: string | null;
  /** A chave do artigo, para o link `/ajuda/<chave>`. */
  artigo: string;
  /** Os passos na ordem do artigo: todos na melhor seção; nas outras, os que casam. */
  passos: string[];
  pontos: number;
};

// ─── Índice ──────────────────────────────────────────────────────────────────

function secoesDoArtigo(a: ArtigoDeAjuda): SecaoIndexada[] {
  return a.secoes.map((s) => ({
    chave: a.chave,
    modulo: moduloDoArtigo(a),
    tela: a.titulo,
    secao: s.titulo,
    caminho: a.caminhos[0] ?? null,
    resumo: a.resumo,
    passos: s.passos,
    dicas: a.dicas ?? [],
  }));
}

/**
 * Os não periódicos da aba Gerar do eSocial, cada um como uma seção do
 * artigo do eSocial: "término de sócio" e "2399" caem no mesmo lugar, com o link
 * que já abre a janela do evento.
 */
function secoesDoEsocial(): SecaoIndexada[] {
  return EVENTOS_DO_CATALOGO.map((e) => ({
    chave: "dp2_esocial",
    modulo: "dp2_esocial",
    tela: "eSocial",
    secao: `Gerar o evento ${e.nome} (${e.codigo})`,
    caminho: `/dp/esocial?gerar=${encodeURIComponent(e.chave)}`,
    resumo: `${e.nome} (${e.codigo}): ${e.descricao}.`,
    passos: [
      `No menu do DP, abra Operação › eSocial e confira a empresa na faixa da empresa, no alto da tela.`,
      `Abra a aba “Gerar” e, no quadro “Não periódicos”, clique em “Gerar” na linha “${e.nome} · ${e.codigo}” (${e.descricao.toLowerCase()}).`,
      e.daPessoa
        ? "Na janela, escolha o colaborador, preencha o que o evento pede e gere: o evento entra na fila do eSocial para enviar."
        : "Na janela, preencha o que o evento pede e gere: o evento entra na fila do eSocial para enviar.",
      "Para transmitir, clique em “Enviar N prontos”, no alto da tela, e no botão do grupo do evento. Alguns minutos depois, use “Consultar o retorno”.",
    ],
    dicas: [],
    doCodigo: true,
  }));
}

export const INDICE_DA_AJUDA: readonly SecaoIndexada[] = [...ARTIGOS.flatMap(secoesDoArtigo), ...secoesDoEsocial()];

// ─── Pontuação ───────────────────────────────────────────────────────────────

/** O peso de cada parte: o nome da tela, o título da seção e os passos dizem mais que o resumo e as dicas. */
const PESOS = { tela: 5, secao: 5, passos: 3, resumo: 2, dicas: 1 } as const;

type Normalizada = { s: SecaoIndexada; tela: string; secao: string; passos: string[]; resumo: string; dicas: string };

let normalizadas: Normalizada[] | null = null;
function indiceNormalizado(): Normalizada[] {
  normalizadas ??= INDICE_DA_AJUDA.map((s) => ({
    s,
    tela: normalizar(s.tela),
    secao: normalizar(s.secao),
    passos: s.passos.map(normalizar),
    resumo: normalizar(s.resumo),
    dicas: normalizar(s.dicas.join(" ")),
  }));
  return normalizadas;
}

function pontuar(n: Normalizada, termos: string[]): { pontos: number; passos: number[] } {
  let pontos = 0;
  let achados = 0;
  const contagemDoPasso = n.passos.map(() => 0);
  for (const t of termos) {
    const nosPassos = n.passos.map((p) => casa(p, t));
    nosPassos.forEach((c, i) => c && (contagemDoPasso[i]! += ehCodigo(t) ? 3 : 1));
    const peso = Math.max(
      casa(n.tela, t) ? PESOS.tela : 0,
      casa(n.secao, t) ? PESOS.secao : 0,
      nosPassos.some(Boolean) ? PESOS.passos : 0,
      casa(n.resumo, t) ? PESOS.resumo : 0,
      casa(n.dicas, t) ? PESOS.dicas : 0,
    );
    if (peso > 0) {
      achados++;
      // A tela com o nome do que a pessoa procura ganha das que só a citam
      // ("transferência" acha Transferências antes do Início).
      if (casa(n.tela, t) && peso < PESOS.tela + PESOS.secao) pontos += 3;
      // O código do evento é o termo mais preciso que a pessoa pode dar.
      pontos += ehCodigo(t) ? peso * 3 : peso;
    }
  }
  // Achar todos os termos vale mais que achar um só muitas vezes.
  if (achados > 1) pontos *= 1 + (achados - 1) / termos.length;
  const passos = contagemDoPasso.map((c, i) => [c, i] as const).filter(([c]) => c > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => i);
  return { pontos, passos };
}

/** Quem vê o artigo: a regra é `podeLerOArtigo` (`acesso.ts`); aqui só se pergunta. */
export type PodeVer = (modulo: string | null, chave: string) => boolean;

/**
 * A seção que mais combina volta inteira (até 10 passos): é o passo a passo
 * que a Ceci vai contar, e pular passo quebra o procedimento. As outras voltam
 * só com os passos que casam (até 3), para a Ceci ver onde mais o assunto aparece.
 */
const PASSOS_DA_MELHOR = 10;
const PASSOS_DAS_OUTRAS = 3;

/**
 * As seções que mais combinam com o termo, entre as que a pessoa enxerga.
 * `podeVer` recebe o módulo do artigo (nulo nas telas gerais) e a chave dele.
 */
export function buscarNaAjuda(termo: string, podeVer: PodeVer, limite = 5): ResultadoDaBusca[] {
  const termos = termosDaBusca(termo);
  if (termos.length === 0) return [];
  const pontuadas = indiceNormalizado()
    .filter((n) => podeVer(n.s.modulo, n.s.chave))
    .map((n) => ({ n, ...pontuar(n, termos) }))
    .filter((x) => x.pontos > 0)
    // No empate, a seção que vem do código da tela ganha da do artigo: ela tem o link que abre a janela.
    .sort((a, b) => b.pontos - a.pontos || Number(b.n.s.doCodigo ?? false) - Number(a.n.s.doCodigo ?? false));
  const melhor = pontuadas[0]?.pontos ?? 0;
  // Quando a melhor vem do código da tela (o catálogo dos não periódicos), o
  // texto do mesmo artigo sai: ele pode estar defasado (15/12/2026: o artigo do
  // DP ainda mandava o S-2399 para "Trabalhadores", que o menu substituiu).
  const primeira = pontuadas[0];
  const doCodigo = primeira?.n.s.doCodigo ? primeira.n.s.chave : null;
  return pontuadas
    .filter((x) => !doCodigo || x.n.s.doCodigo || x.n.s.chave !== doCodigo)
    // O que fica muito atrás da melhor só confunde: a Ceci cita o que vier.
    .filter((x) => x.pontos >= melhor * 0.35)
    .slice(0, Math.max(1, Math.min(limite, 5)))
    .map(({ n, pontos, passos }, posicao) => {
      const todos = n.s.passos;
      const max = posicao === 0 ? PASSOS_DA_MELHOR : PASSOS_DAS_OUTRAS;
      const indices = posicao === 0 || todos.length <= max || passos.length === 0 ? todos.map((_, i) => i) : passos;
      const escolhidos = indices.slice(0, max).sort((a, b) => a - b);
      return {
        tela: n.s.tela,
        secao: n.s.secao,
        caminho: n.s.caminho,
        artigo: n.s.chave,
        passos: escolhidos.map((i) => todos[i]!),
        pontos: Math.round(pontos * 10) / 10,
      };
    });
}

// ─── A busca da central /ajuda ───────────────────────────────────────────────

export type ArtigoAchado = {
  chave: string;
  tela: string;
  secao: string;
  /** A seção do artigo (`#secao-N`) ou, no evento do eSocial, a tela já com a janela aberta. */
  href: string;
};

/**
 * Os artigos que respondem ao que se digitou na central, do mais provável para o
 * menos, cada um pela seção que mais combina. É a mesma conta da Ceci
 * (`pontuar`), com um resultado por artigo em vez de cinco seções (BUG-1401).
 */
export function buscarArtigos(termo: string, podeVer: PodeVer, limite = 6): ArtigoAchado[] {
  const termos = termosDaBusca(termo);
  if (termos.length === 0) return [];
  const melhores = new Map<string, { n: Normalizada; pontos: number }>();
  for (const n of indiceNormalizado()) {
    if (!podeVer(n.s.modulo, n.s.chave)) continue;
    const { pontos } = pontuar(n, termos);
    const atual = melhores.get(n.s.chave);
    // No empate, a do código da tela ganha: ela abre a janela do evento.
    if (pontos > 0 && (!atual || pontos > atual.pontos || (pontos === atual.pontos && n.s.doCodigo && !atual.n.s.doCodigo))) melhores.set(n.s.chave, { n, pontos });
  }
  const ordenados = [...melhores.values()].sort((a, b) => b.pontos - a.pontos);
  const corte = (ordenados[0]?.pontos ?? 0) * 0.35;
  return ordenados
    .filter((x) => x.pontos >= corte)
    .slice(0, limite)
    .map(({ n: { s } }) => {
      const i = ARTIGOS.find((a) => a.chave === s.chave)?.secoes.findIndex((x) => x.titulo === s.secao) ?? -1;
      const artigo = `/ajuda/${encodeURIComponent(s.chave)}`;
      return { chave: s.chave, tela: s.tela, secao: s.secao, href: s.doCodigo && s.caminho ? s.caminho : i >= 0 ? `${artigo}#secao-${i}` : artigo };
    });
}
