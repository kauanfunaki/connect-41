// As palavras da busca da ajuda (16/12/2026) — separadas de `busca.ts` porque a
// central roda no navegador e não pode levar os artigos inteiros junto. A mesma
// régua vale para a Ceci, para os artigos e para os cartões da central.

/**
 * Minúsculo, sem acento, e o código de evento num formato só: "S-2399",
 * "s 2399" e "S2399" viram "s2399".
 */
export function normalizar(texto: string): string {
  return texto
    // NFKD, e não NFD: o "º" vira "o", e "13º" e "13o" são a mesma palavra.
    .normalize("NFKD")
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
  [/\bdecimo terceiro\b|\b13o?( salario)?\b/g, " 13o salario "],
  // "Convidar o cliente" é dar acesso ao portal; "abrir empresa" é o processo do Societário.
  [/\bconvid\w*|\bconvites?\b/g, " portal "],
  [/\babrir (uma )?empresas?\b|\babertura de empresas?\b/g, " abertura processo "],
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

export const ehCodigo = (t: string) => /^s\d{4}$/.test(t);

/** As que, sem o fim, viram outra palavra: "feriado" acharia "férias". */
const INTEIRAS = new Set(["feriado", "feriados"]);

/** O começo da palavra que conta: "transferencia" acha "transferencias", "horas" acha "hora". */
function raiz(t: string): string {
  if (INTEIRAS.has(t)) return "feriado";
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
export function casa(texto: string, termo: string): boolean {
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

/**
 * O cartão da central casa com o que se digitou quando **todas** as palavras
 * aparecem em algum dos textos dele, cada uma no começo de uma palavra — "hora
 * extra" acha "Horas extras". Até 16/12/2026 comparava a frase inteira, e 35 de
 * 45 buscas reais não achavam nada (BUG-1401). Com menos de 3 letras, ou só
 * palavras de pergunta, vale o pedaço de texto, como antes.
 */
export function casaComABusca(termo: string, textos: readonly string[]): boolean {
  const alvo = normalizar(termo).trim();
  if (!alvo) return true;
  const normalizados = textos.map(normalizar);
  if (normalizados.some((t) => t.includes(alvo))) return true;
  const termos = termosDaBusca(termo);
  return termos.length > 0 && termos.every((t) => normalizados.some((n) => casa(n, t)));
}
