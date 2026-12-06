import { decryptWithSecret, encryptWithSecret } from "@/lib/crypto";

// Os tokens do Google e da Microsoft (OAuthAccount.accessToken e refreshToken)
// guardados cifrados (05/12/2026, MEL-1107). Antes ficavam em texto nas colunas:
// quem lesse o banco (backup, console, dump) usava a conta da pessoa.
//
// - AES-256-GCM, o mesmo do cofre das integrações (src/lib/crypto.ts), com
//   chave própria: OAUTH_TOKENS_ENCRYPTION_KEY. Separada da
//   SECRETS_ENCRYPTION_KEY para que vazar ou trocar uma não alcance a outra.
// - O valor cifrado começa com "enc1:"; sem o prefixo é texto puro, das linhas
//   gravadas antes da troca. A leitura aceita os dois até o backfill
//   (scripts/cifrar-tokens-oauth.ts) passar por todas, e a renovação regrava
//   cifrado o que ainda estava em texto.
// - Sem a variável, nada se grava em texto: conectar conta falha com aviso e a
//   renovação devolve null (a tela pede para reconectar). Token já cifrado sem
//   a chave (ou com a chave errada) também lê null. Texto puro antigo continua
//   lido, para a troca não derrubar quem já estava conectado.

export const VARIAVEL_DA_CHAVE = "OAUTH_TOKENS_ENCRYPTION_KEY";
const SAL = "connect41-oauth-tokens";
const PREFIXO = "enc1:";

export class ChaveDosTokensAusente extends Error {
  constructor() {
    super(`${VARIAVEL_DA_CHAVE} não configurada: os tokens do Google e da Microsoft não são gravados em texto.`);
    this.name = "ChaveDosTokensAusente";
  }
}

function chave(): string | null {
  return process.env[VARIAVEL_DA_CHAVE] || null;
}

/** O token já está cifrado (tem o prefixo do cofre). Vazio conta como cifrado: não há o que proteger. */
export function tokenCifrado(valor: string): boolean {
  return valor === "" || valor.startsWith(PREFIXO);
}

/** O valor para gravar na coluna. Sem a chave, lança ChaveDosTokensAusente em vez de gravar em texto. */
export function cifrarToken(token: string): string {
  if (tokenCifrado(token)) return token;
  const segredo = chave();
  if (!segredo) throw new ChaveDosTokensAusente();
  return PREFIXO + encryptWithSecret(token, segredo, SAL);
}

/**
 * O token em claro, para mandar ao provedor. Texto puro (linha antiga) volta
 * como está; cifrado sem a chave certa volta null, e quem chama trata como
 * conta a reconectar. Nunca loga o valor.
 */
export function lerToken(valor: string): string | null {
  if (!valor.startsWith(PREFIXO)) return valor;
  const segredo = chave();
  if (!segredo) {
    console.error(`[tokensOAuth] token cifrado e ${VARIAVEL_DA_CHAVE} ausente`);
    return null;
  }
  try {
    return decryptWithSecret(valor.slice(PREFIXO.length), segredo, SAL);
  } catch {
    console.error("[tokensOAuth] token cifrado que não abre com a chave atual");
    return null;
  }
}
