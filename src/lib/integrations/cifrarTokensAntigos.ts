import { getPrisma } from "@/lib/prisma";
import { cifrarToken, tokenCifrado, VARIAVEL_DA_CHAVE } from "@/lib/integrations/tokensOAuth";

// Backfill do MEL-1107 (05/12/2026): cifra os tokens do Google e da Microsoft
// gravados em texto antes da troca. Roda sozinho quando o servidor de produção
// sobe (src/instrumentation.ts) e também pelo script
// scripts/cifrar-tokens-oauth.ts. Não é migration do Prisma porque o banco não
// sabe fazer o AES-256-GCM do cofre; as colunas continuam as mesmas (Text).
//
// Seguro de rodar quantas vezes for: só toca a linha que ainda tem texto, e só
// troca se ela não mudou desde a leitura (uma renovação de token no meio-tempo
// já grava cifrado). Nunca imprime token: só as contagens.

export type ResultadoDoBackfill = {
  /** Linhas com algum token ainda em texto, antes de rodar. */
  emTexto: number;
  cifradas: number;
  /** Mudaram entre a leitura e a gravação; a próxima rodada (ou a renovação) cuida. */
  puladas: number;
  semChave: boolean;
};

export async function cifrarTokensAntigos(opcoes: { aplicar: boolean }): Promise<ResultadoDoBackfill> {
  const prisma = getPrisma();
  const linhas = await prisma.oAuthAccount.findMany({ select: { id: true, accessToken: true, refreshToken: true } });
  const emTexto = linhas.filter((l) => !tokenCifrado(l.accessToken) || !tokenCifrado(l.refreshToken));
  const semChave = !process.env[VARIAVEL_DA_CHAVE];
  const resultado: ResultadoDoBackfill = { emTexto: emTexto.length, cifradas: 0, puladas: 0, semChave };
  if (!opcoes.aplicar || semChave) return resultado;

  for (const l of emTexto) {
    const { count } = await prisma.oAuthAccount.updateMany({
      where: { id: l.id, accessToken: l.accessToken, refreshToken: l.refreshToken },
      data: { accessToken: cifrarToken(l.accessToken), refreshToken: cifrarToken(l.refreshToken) },
    });
    if (count) resultado.cifradas++;
    else resultado.puladas++;
  }
  return resultado;
}
