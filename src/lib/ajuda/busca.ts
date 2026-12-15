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
  /** Montada do código da tela (o catálogo do "Gerar evento ▾"), e não do texto do artigo. */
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

// ─── Texto ───────────────────────────────────────────────────────────────────

/**
 * Minúsculo, sem acento, e o código de evento num formato só: "S-2399",
 * "s 2399" e "S2399" viram "s2399".
 */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bs[\s-]?(\d{4})\b/g, "s$1");
}

/** As palavras de pergunta que não dizem o assunto: "onde gero o evento" fica só com "evento". */
const VAZIAS = new Set(
  (
    "onde como qual quais quem quando porque por para pra pro com sem que uma umas uns dos das nos nas num numa " +
    "meu minha meus minhas seu sua isso isto esse essa este esta aqui ali tem ter fica ficam faco faz fazer " +
    "feito posso pode podemos consigo consegue gero gera gerar vejo ver acho achar encontro encontrar acesso " +
    "acessar abro abrir lanco lancar preciso quero queria sobre tela telas connect sistema ajuda mais muito"
  ).split(" "),
);

/**
 * Sinônimos de quem pergunta, trocados pelas palavras dos artigos. Só o que a
 * busca por palavra não acha sozinha — "folha de ponto" casaria com a folha de
 * pagamento, e "ponto" com o Pontomais.
 */
const SINONIMOS: readonly [RegExp, string][] = [
  [/\b(folha|cartao|controle|registro) de ponto\b|\bbanco de horas\b|\bhoras? extras?\b|\bponto\b/g, " horas extras "],
  [/\bdemiss\w*|\bdemit\w*/g, " rescisao desligamento "],
  [/\bcontracheques?\b/g, " holerite "],
  [/\bnotas? fisca(l|is)\b/g, " documentos fiscais "],
];

/** Os termos da busca, já normalizados: as palavras com 3 letras ou mais e os códigos de evento. */
export function termosDaBusca(termo: string): string[] {
  let texto = normalizar(termo);
  // "2399" sozinho é o código do evento: vira "s2399", como no artigo.
  texto = texto.replace(/(^|[^\w])([1-5]\d{3})(?!\d)/g, (_t, antes: string, n: string) => `${antes}s${n}`);
  for (const [padrao, troca] of SINONIMOS) texto = texto.replace(padrao, troca);
  const palavras = texto.split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !VAZIAS.has(p));
  return [...new Set(palavras)].slice(0, 8);
}

const ehCodigo = (t: string) => /^s\d{4}$/.test(t);

/** O começo da palavra que conta: "transferencia" acha "transferencias", "horas" acha "hora". */
function raiz(t: string): string {
  if (ehCodigo(t) || t.length <= 4) return t;
  return t.slice(0, Math.max(4, t.length - 2));
}

/** Dígito de 0 a 9 — pelo código do caractere, sem regex sobre o texto da pessoa. */
function ehDigito(c: number): boolean {
  return c >= 48 && c <= 57;
}

/** Letra minúscula sem acento ou dígito: o texto já vem de `normalizar`. */
function ehLetraOuDigito(c: number): boolean {
  return ehDigito(c) || (c >= 97 && c <= 122);
}

/** Se o termo aparece no texto (já normalizado) no começo de alguma palavra. */
function casa(texto: string, termo: string): boolean {
  const r = raiz(termo);
  let i = texto.indexOf(r);
  while (i >= 0) {
    if (i === 0 || !ehLetraOuDigito(texto.charCodeAt(i - 1))) {
      // O código casa inteiro: "s2399" não acha "s23990". Depois do fim, charCodeAt dá NaN: não é dígito.
      if (!ehCodigo(termo) || !ehDigito(texto.charCodeAt(i + r.length))) return true;
    }
    i = texto.indexOf(r, i + 1);
  }
  return false;
}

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
 * Os eventos do menu "Gerar evento ▾" do eSocial, cada um como uma seção do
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
      `Abra o menu “Gerar evento ▾”, no alto da tela, e escolha “${e.nome} · ${e.codigo}” (${e.descricao.toLowerCase()}).`,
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

/**
 * A seção que mais combina volta inteira (até 10 passos): é o passo a passo
 * que a Ceci vai contar, e pular passo quebra o procedimento. As outras voltam
 * só com os passos que casam (até 3), para a Ceci ver onde mais o assunto aparece.
 */
const PASSOS_DA_MELHOR = 10;
const PASSOS_DAS_OUTRAS = 3;

/**
 * As seções que mais combinam com o termo, entre as que a pessoa enxerga.
 * `podeVer` recebe o módulo do artigo (nulo nas telas gerais).
 */
export function buscarNaAjuda(termo: string, podeVer: (modulo: string | null) => boolean, limite = 5): ResultadoDaBusca[] {
  const termos = termosDaBusca(termo);
  if (termos.length === 0) return [];
  const pontuadas = indiceNormalizado()
    .filter((n) => podeVer(n.s.modulo))
    .map((n) => ({ n, ...pontuar(n, termos) }))
    .filter((x) => x.pontos > 0)
    // No empate, a seção que vem do código da tela ganha da do artigo: ela tem o link que abre a janela.
    .sort((a, b) => b.pontos - a.pontos || Number(b.n.s.doCodigo ?? false) - Number(a.n.s.doCodigo ?? false));
  const melhor = pontuadas[0]?.pontos ?? 0;
  // Quando a melhor vem do código da tela (o catálogo do "Gerar evento ▾"), o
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
