import { decryptSecret, encryptSecret, pareceCifrado } from "@/lib/crypto";

// O usuário e o endereço das senhas do Apoio (BpoCredential.username e url),
// cifrados como a senha desde 07/12/2026 (MEL-1157): ao lado da senha cifrada,
// o par login + site em texto já dizia muito a quem lesse um dump do banco.
//
// Os de antes, em texto, continuam lidos como estão até o
// scripts/seguranca/recifrar-segredos.ts --aplicar passar por eles. O que não
// abre com a chave atual aparece como aviso na linha, sem derrubar a lista.

/** O texto que a lista mostra no lugar do valor que não abre com a chave atual. */
export const CAMPO_ILEGIVEL = "(não abre com a chave atual)";

/** O valor para gravar: cifrado, ou null quando vazio. */
export function cifrarCampo(valor: string | null | undefined): string | null {
  return valor ? encryptSecret(valor) : null;
}

/** O valor para a tela: o cifrado aberto, ou o texto antigo como está. */
export function abrirCampo(valor: string | null): string | null {
  if (!valor || !pareceCifrado(valor)) return valor;
  try {
    return decryptSecret(valor);
  } catch (err) {
    console.error("[apoio/senhas] campo que não abre:", err instanceof Error ? err.message : err);
    return CAMPO_ILEGIVEL;
  }
}
