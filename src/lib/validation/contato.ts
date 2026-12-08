/**
 * Telefone e e-mail de contato (Notion 07/12/2026, ponto 7): a máscara
 * brasileira do telefone enquanto digita e as regras que o navegador e o
 * servidor conferem. Só regra, sem Prisma: serve aos componentes "use client"
 * e às actions.
 *
 * Telefone: DDD + número, 10 dígitos (fixo) ou 11 (celular), gravado com a
 * máscara — "(41) 3333-3333", "(41) 99999-9999". E-mail: algo@domínio.tld.
 */

const MAX_DIGITOS_DO_TELEFONE = 11;

/**
 * A máscara enquanto digita: só dígitos, até 11, com os parênteses do DDD, o
 * espaço e o traço no lugar. O traço anda com o tamanho: 4 dígitos antes dele
 * no fixo, 5 no celular.
 */
export function mascararTelefone(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, MAX_DIGITOS_DO_TELEFONE);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const antes = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, antes)}-${resto.slice(antes)}`;
}

/** 10 ou 11 dígitos, e nada além de dígito e pontuação de telefone. */
export function telefoneValido(texto: string): boolean {
  if (!/^[\d\s()+\-.]+$/.test(texto)) return false;
  const n = texto.replace(/\D/g, "").length;
  return n === 10 || n === 11;
}

/** O telefone válido como se grava: com a máscara. Inválido volta `null`. */
export function telefoneGravado(texto: string): string | null {
  return telefoneValido(texto) ? mascararTelefone(texto) : null;
}

/** O `pattern` do campo, sobre o texto já mascarado. */
export const PADRAO_DO_TELEFONE = String.raw`\(\d{2}\) \d{4,5}-\d{4}`;
export const DICA_DO_TELEFONE = "Digite o DDD e o número, como (41) 99999-9999.";
export const EXEMPLO_DO_TELEFONE = "(41) 99999-9999";

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;

/** algo@domínio.tld: um @, sem espaço, com ponto no domínio. */
export function emailValido(texto: string): boolean {
  return EMAIL.test(texto);
}

/** O `pattern` do campo — o mesmo da `emailValido`, para o navegador avisar antes de enviar. */
export const PADRAO_DO_EMAIL = String.raw`[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}`;
export const DICA_DO_EMAIL = "Digite um e-mail válido, como nome@empresa.com.br.";
