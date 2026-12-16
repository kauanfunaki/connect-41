// Roda uma vez quando o servidor Next sobe (self-hosted via `next start`, ver
// output: "standalone" em next.config.ts). Usado para iniciar o motor de
// alertas internamente (src/lib/alerts.ts) em vez de depender de um
// scheduler externo (n8n) chamando POST /api/cron/alerts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Só o servidor de produção roda as rotinas. O `.env` local aponta para o
    // banco de produção, então um `next dev` na máquina de alguém dispararia
    // alertas e obrigações em cima dos dados reais, em paralelo com o servidor
    // de verdade (visto em 30/09, antes de abrir as telas para o redesign).
    // A chave dos segredos forte, ou o servidor de produção não sobe (MEL-1157).
    const { exigirChaveForteAoSubir } = await import("@/lib/seguranca/chaveAoSubir");
    exigirChaveForteAoSubir(process.env.NODE_ENV === "production");

    if (process.env.NODE_ENV !== "production") {
      // O Omie simulado (08/12/2026, MEL-1150): com OMIE_SIMULADO e banco local,
      // as chamadas ao Omie respondem dos arquivos — para testar sem conta real.
      const { ligarOmieSimuladoSePedido } = await import("@/lib/integracoes/omie/simulado");
      ligarOmieSimuladoSePedido();
      return;
    }

    const { startAlertScheduler } = await import("@/lib/alerts");
    startAlertScheduler();
    const { startGithubScheduler } = await import("@/lib/github/scheduler");
    startGithubScheduler();
    // Os webhooks de saída da API (08/12/2026, FUN-1218), de minuto em minuto.
    const { startWebhookScheduler } = await import("@/lib/webhooks/agendador");
    startWebhookScheduler();
    // As regras automáticas das pastas dos Arquivos (15/12/2026, FUN-1335), de minuto em minuto.
    const { startRegrasDosArquivosScheduler } = await import("@/lib/drive/regrasDaPasta/agendador");
    startRegrasDosArquivosScheduler();
    // A importação dos contatos do Acessórias (16/12/2026, FUN-1372), de minuto em minuto.
    const { startImportacaoDeContatosScheduler } = await import("@/lib/contatos/agendador");
    startImportacaoDeContatosScheduler();

    // Tokens do Google e da Microsoft ainda em texto passam a cifrados
    // (MEL-1107). Em segundo plano: não segura a subida do servidor, e sem a
    // OAUTH_TOKENS_ENCRYPTION_KEY só avisa. Imprime contagens, nunca token.
    const { cifrarTokensAntigos } = await import("@/lib/integrations/cifrarTokensAntigos");
    cifrarTokensAntigos({ aplicar: true })
      .then((r) => {
        if (!r.emTexto) return;
        if (r.semChave) console.warn(`[MEL-1107] ${r.emTexto} conta(s) com token em texto e OAUTH_TOKENS_ENCRYPTION_KEY ausente`);
        else console.log(`[MEL-1107] tokens OAuth cifrados: ${r.cifradas}; mudaram no meio-tempo: ${r.puladas}`);
      })
      .catch((err) => console.error("[MEL-1107] backfill dos tokens OAuth", err instanceof Error ? err.message : err));

    // Os links de documento de antes (MEL-1157): o token em claro passa para o
    // hash, com prazo. Em segundo plano, como o de cima. Imprime contagens, nunca token.
    const { hashearTokensAntigos } = await import("@/lib/envios/tokensAntigos");
    hashearTokensAntigos({ aplicar: true })
      .then((r) => {
        if (r.emTexto) console.log(`[MEL-1157] links de documento com token em texto: ${r.emTexto}; passados para o hash: ${r.passados}`);
      })
      .catch((err) => console.error("[MEL-1157] hash dos tokens dos links de documento", err instanceof Error ? err.message : err));
  }
}
