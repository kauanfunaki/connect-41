// Uma tela do Connect em texto, para a Ceci ler (17/12/2026, FUN-1441).
//
// Até aqui ela só sabia o que alguma ferramenta de setor devolvia, e a maior
// parte das telas não tinha ferramenta: "onde está a nota nos Arquivos?" ou "o
// que falta nesta transferência?" ficava sem resposta. Em vez de uma ferramenta
// para cada tela, ela lê a própria tela, como a pessoa a vê — quem busca o HTML
// é `lerTela` (src/lib/ia/lerTela.ts), com a sessão da pessoa. Tela nova já
// nasce legível.
//
// Puro: aqui é só o HTML virando texto e quais endereços podem ser lidos.

import { ehCaminhoInterno } from "@/lib/ia/chat/telas";

// ─── O que pode ser lido ─────────────────────────────────────────────────────

/**
 * O que a Ceci não lê, mesmo que a pessoa abra: o que guarda segredo (senhas,
 * certificados, integrações e chaves), a conta da pessoa e o que não é tela da
 * equipe. As pastas dos Arquivos têm ferramenta própria: abrir "Enviados pelo
 * cliente" pela tela tira a marca de novidade.
 */
const FORA: readonly { comeco: string; motivo: string }[] = [
  ...["/admin", "/configuracoes", "/senhas", "/apoio/senhas", "/certificados"].map((comeco) => ({
    comeco,
    motivo: "Esta tela guarda senhas, chaves ou dados da conta, e a Ceci não a lê. Diga à pessoa para abrir a tela.",
  })),
  ...["/arquivos/empresa", "/arquivos/internas"].map((comeco) => ({
    comeco,
    motivo: "Para as pastas dos Arquivos, use buscar_nos_arquivos ou ver_pasta_dos_arquivos.",
  })),
  ...["/api", "/_next", "/login", "/portal", "/d", "/carreiras", "/admissao", "/teste", "/pedido", "/eventos-do-mes"].map((comeco) => ({
    comeco,
    motivo: "Este endereço não é uma tela da equipe.",
  })),
];

/** O caminho pode ser lido? `erro` diz ao modelo o que fazer no lugar. */
export function caminhoQueACeciLe(bruto: unknown): { caminho: string } | { erro: string } {
  const caminho = typeof bruto === "string" ? bruto.trim() : "";
  if (!ehCaminhoInterno(caminho)) return { erro: "Informe o caminho de uma tela do Connect, começando por /, como veio de listar_minhas_telas ou de um link." };
  // O mesmo endereço que o servidor vai abrir: "..", "%2e" e barra dobrada são resolvidos antes da conferência.
  let url: URL;
  try {
    url = new URL(caminho, "http://connect.local");
    if (url.host !== "connect.local") throw new Error("outro endereço");
  } catch {
    return { erro: "Este caminho não é de uma tela do Connect." };
  }
  let base: string;
  try {
    base = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return { erro: "Este caminho não é de uma tela do Connect." };
  }
  if (/\/\/|\\|\.\./.test(base)) return { erro: "Este caminho não é de uma tela do Connect." };
  const fora = FORA.find((f) => base === f.comeco || base.startsWith(`${f.comeco}/`));
  return fora ? { erro: fora.motivo } : { caminho: `${url.pathname}${url.search}` };
}

// ─── HTML → texto ────────────────────────────────────────────────────────────

const SEM_FECHAMENTO = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
/** Some com tudo o que está dentro. */
const CALADOS = new Set(["script", "style", "svg", "noscript", "template", "head", "nav", "iframe", "canvas"]);
const BLOCOS = new Set([
  "address", "article", "aside", "blockquote", "dd", "details", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "header",
  "hr", "label", "main", "ol", "p", "pre", "section", "summary", "table", "tbody", "tfoot", "thead", "tr", "ul",
]);

/** Só mudam o jeito da letra: o texto dos dois lados é uma palavra só. O resto, na tela, tem um respiro no meio. */
const DA_LETRA = new Set(["b", "strong", "i", "em", "u", "mark", "sup", "sub", "small", "wbr", "time"]);

const ENTIDADES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function semEntidades(t: string): string {
  return t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (inteiro, hex?: string, dec?: string, nome?: string) => {
    if (nome) return ENTIDADES[nome.toLowerCase()] ?? inteiro;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

type Atributos = Readonly<Record<string, string>>;

function lerAtributos(bruto: string): Atributos {
  const a: Record<string, string> = {};
  for (const m of bruto.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) a[m[1]!.toLowerCase()] = semEntidades(m[2] ?? m[3] ?? m[4] ?? "");
  return a;
}

/** As etiquetas e os textos do HTML, em ordem. O do React é bem formado; o `>` dentro de aspas não fecha a etiqueta. */
const PEDACO = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+|</gi;

/** Não aparece para quem está na tela: escondido, só enfeite, ou a versão do celular de uma lista que a tabela já mostra. */
function escondido(a: Atributos): boolean {
  if (a["aria-hidden"] === "true") return true;
  if ("hidden" in a) return true;
  const classes = (a.class ?? "").split(/\s+/);
  if (classes.includes("hidden")) return !classes.some((c) => /^(sm|md|lg|xl|2xl|@(?!max-)[^:]+):(block|flex|grid|table|inline|inline-flex|inline-block|table-cell|table-row|contents)$/.test(c));
  return classes.some((c) => /^(sm|md|lg|xl|2xl|@(?!max-)[^:]+):hidden$/.test(c));
}

/** O trecho que chegou depois (Suspense): o React o manda escondido, no fim, e o navegador o põe no lugar. */
const ehTrechoDepois = (a: Atributos) => "hidden" in a && /^S:/.test(a.id ?? "");

/**
 * O texto de terceiro não pode imitar um link: só âncora de verdade vira
 * `[rótulo](/caminho)`, que é o que a resposta da Ceci pode repetir
 * (`linksDasFerramentas`, em ./chat/links.ts).
 */
const semLinkFalso = (t: string) => t.replace(/\]\s*\(/g, "] · (");

/** O miolo da tela (o `<main>` e o que chegou depois dele) em linhas de texto. */
export function telaEmTexto(html: string): string {
  let saida = "";
  const pilha: { tag: string; calado: boolean; dentro: boolean; aoFechar: string; nome: string }[] = [];
  const estado = () => pilha.at(-1) ?? { calado: false, dentro: false };
  const escrever = (t: string) => { saida += t; };
  const quebrar = () => { if (saida && !saida.endsWith("\n")) saida += "\n"; };
  /** Onde começou o link aberto, para juntar o rótulo dele. */
  let link: { inicio: number; href: string } | null = null;
  let opcaoEscolhida = false;
  /** Onde começou o botão aberto, para usar o nome dele só quando não há texto. */
  let botao = 0;
  /** O "Carregando…" de um trecho que chegou depois (`<!--$?-->` até o `<!--/$-->` dele): quantas marcas abertas. */
  let espera = 0;
  /** Os trechos que faltavam dentro da tela: só eles entram quando chegam (o do menu fica de fora). */
  const faltam = new Set<string>();

  for (const m of html.matchAll(PEDACO)) {
    const [inteiro, fecha, nomeBruto, resto] = m;
    if (inteiro.startsWith("<!--")) {
      if (inteiro === "<!--$?-->") espera++;
      else if (espera > 0 && /^<!--\$!?-->$/.test(inteiro)) espera++;
      else if (espera > 0 && inteiro === "<!--/$-->") espera--;
      continue;
    }
    if (!nomeBruto) {
      const { calado, dentro } = estado();
      if (calado || espera > 0 || !dentro || inteiro.startsWith("<!")) continue;
      const pai = pilha.at(-1)?.tag;
      if (pai === "option" && !opcaoEscolhida) continue;
      escrever(semLinkFalso(semEntidades(inteiro)).replace(/\s+/g, " "));
      continue;
    }
    const tag = nomeBruto.toLowerCase();
    if (fecha) {
      const i = pilha.findLastIndex((p) => p.tag === tag);
      if (i < 0) continue;
      const aberto = pilha[i]!;
      if (!DA_LETRA.has(tag) && saida && !/\s$/.test(saida)) escrever(" ");
      if (!aberto.calado && aberto.dentro) {
        if (tag === "a" && link) {
          const rotulo = saida.slice(link.inicio).replace(/\s+/g, " ").replace(/[[\]]/g, "").replace(/^[\s#|-]+|[\s|]+$/g, "");
          saida = saida.slice(0, link.inicio) + (rotulo ? `[${rotulo.slice(0, 160)}](${link.href})` : "");
          link = null;
        }
        if (tag === "button") {
          const texto = saida.slice(botao).replace(/\s+/g, " ").trim() || aberto.nome;
          saida = saida.slice(0, botao) + (texto ? `{${texto}} ` : "");
        }
        escrever(aberto.aoFechar);
        if (BLOCOS.has(tag) || tag === "li" || /^h[1-6]$/.test(tag)) quebrar();
      }
      pilha.length = i;
      continue;
    }
    const a = lerAtributos(resto ?? "");
    const cima = estado();
    if (cima.dentro && /^[BP]:/.test(a.id ?? "")) faltam.add(a.id.slice(2));
    const depois = ehTrechoDepois(a) && faltam.has(a.id!.slice(2));
    const dentro = cima.dentro || tag === "main" || depois;
    const calado = (cima.calado && !depois) || CALADOS.has(tag) || (!depois && escondido(a));
    let aoFechar = "";
    if (!calado && dentro && espera === 0) {
      if (!DA_LETRA.has(tag) && saida && !/\s$/.test(saida)) escrever(" ");
      if (BLOCOS.has(tag) || tag === "li") quebrar();
      if (tag === "br") escrever("\n");
      else if (tag === "li") escrever("- ");
      else if (tag === "td" || tag === "th") aoFechar = " | ";
      else if (/^h[1-6]$/.test(tag)) { quebrar(); escrever("## "); }
      else if (tag === "a" && !link && a.href && ehCaminhoInterno(a.href)) link = { inicio: saida.length, href: a.href };
      else if (tag === "button") botao = saida.length;
      else if (tag === "input") escrever(campoEmTexto(a));
      else if (tag === "option") opcaoEscolhida = "selected" in a;
      else if (tag === "img" && a.alt) escrever(` ${semLinkFalso(a.alt)} `);
    }
    if (!SEM_FECHAMENTO.has(tag) && !/\/\s*$/.test(resto ?? "")) pilha.push({ tag, calado: calado || espera > 0, dentro, aoFechar, nome: semLinkFalso(a["aria-label"] ?? "") });
  }

  return saida
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(/(\| )+(?=\|)/g, "").replace(/^[\s|]+|[\s|]+$/g, "").trim())
    .filter((l) => l && l !== "-" && l !== "##" && !l.startsWith("{Falar com a Ceci"))
    .join("\n");
}

/**
 * O que o Next decidiu depois de começar a responder (a tela abre com 200 e o
 * aviso vem no meio): "não encontrada" — é também a resposta de quem não tem
 * acesso — ou outra tela no lugar. `null` = a tela é esta mesmo. O texto de
 * ninguém imita a marca: nele as aspas chegam escapadas.
 */
export function desvioDaTela(html: string): { naoEncontrada: true } | { para: string } | null {
  const marca = /<template data-dgst="(NEXT_[^"]+)"/.exec(html)?.[1];
  if (!marca) return null;
  if (/^NEXT_HTTP_ERROR_FALLBACK;40[134]/.test(marca)) return { naoEncontrada: true };
  const para = /^NEXT_REDIRECT;(?:replace|push);(.+);30\d;$/.exec(semEntidades(marca))?.[1];
  return para ? { para } : null;
}

/** O campo preenchido ou marcado. Senha nunca, e campo vazio não diz nada. */
function campoEmTexto(a: Atributos): string {
  const tipo = (a.type ?? "text").toLowerCase();
  if (tipo === "hidden" || tipo === "password" || tipo === "file") return "";
  if (tipo === "checkbox" || tipo === "radio") return "checked" in a ? " (marcado) " : " (desmarcado) ";
  const valor = a.value?.trim();
  if (!valor) return "";
  return ` ${semLinkFalso(a["aria-label"] ? `${a["aria-label"]}: ${valor}` : valor)} `;
}

/** Quanto da tela vai por vez ao modelo: entra no prompt de todas as rodadas seguintes. */
export const CARACTERES_POR_PARTE = 12_000;

/** A parte pedida (de 1 em diante), cortada em fim de linha, e quantas há. */
export function parteDaTela(texto: string, parte: number): { texto: string; parte: number; partes: number } {
  const partes: string[] = [];
  let atual = "";
  for (const linha of texto.split("\n")) {
    const l = linha.slice(0, CARACTERES_POR_PARTE);
    if (atual && atual.length + l.length + 1 > CARACTERES_POR_PARTE) {
      partes.push(atual);
      atual = "";
    }
    atual += atual ? `\n${l}` : l;
  }
  if (atual) partes.push(atual);
  const n = Math.min(Math.max(1, Math.floor(parte) || 1), Math.max(1, partes.length));
  return { texto: partes[n - 1] ?? "", parte: n, partes: partes.length };
}
