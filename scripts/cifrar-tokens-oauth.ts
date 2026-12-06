// Cifra os tokens do Google e da Microsoft ainda em texto (MEL-1107).
//
//   npx tsx --env-file=.env scripts/cifrar-tokens-oauth.ts            # só conta
//   npx tsx --env-file=.env scripts/cifrar-tokens-oauth.ts --aplicar  # cifra
//
// Normalmente não precisa: o servidor de produção faz o mesmo quando sobe
// (src/instrumentation.ts). Serve para conferir que não sobrou nenhum em texto
// (rodar sem --aplicar e ver "em texto: 0") e para cifrar sem esperar um deploy.
// O .env usado precisa da mesma OAUTH_TOKENS_ENCRYPTION_KEY do EasyPanel; com
// outra chave os tokens ficam ilegíveis para o servidor e as contas pedem para
// reconectar. Imprime só contagens, nunca token.

import { cifrarTokensAntigos } from "../src/lib/integrations/cifrarTokensAntigos";

const aplicar = process.argv.includes("--aplicar");

cifrarTokensAntigos({ aplicar })
  .then((r) => {
    console.log(`Contas com token em texto: ${r.emTexto}`);
    if (r.semChave) {
      console.log("OAUTH_TOKENS_ENCRYPTION_KEY ausente neste .env: nada foi cifrado.");
      process.exitCode = aplicar ? 1 : 0;
      return;
    }
    if (!aplicar) {
      console.log("Só contagem. Para cifrar, rode de novo com --aplicar.");
      return;
    }
    console.log(`Cifradas: ${r.cifradas} · mudaram no meio-tempo (ficam para a próxima): ${r.puladas}`);
  })
  .catch((err) => {
    console.error("Falhou:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
