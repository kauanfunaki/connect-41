// O relógio dos webhooks (08/12/2026, fase 3 da API, FUN-1218): de minuto em
// minuto, a passada que varre, distribui, entrega e limpa (`rodarWebhooks`).
// Servidor persistente (standalone/EasyPanel), como o agendador do GitHub; a
// rota /api/cron/webhooks acorda a mesma passada de fora. As entregas reservam
// a vez no banco, então as duas juntas não mandam a mesma entrega duas vezes.

const state = globalThis as unknown as { __webhookScheduler?: { timer: ReturnType<typeof setTimeout> | null; stopped: boolean } };

export function webhooksLigados() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.WEBHOOKS_ENABLED !== "false";
}

export function startWebhookScheduler() {
  if (!webhooksLigados() || state.__webhookScheduler) return;
  const scheduler = { timer: null as ReturnType<typeof setTimeout> | null, stopped: false };
  state.__webhookScheduler = scheduler;
  const run = async () => {
    if (scheduler.stopped) return;
    try {
      const { rodarWebhooks } = await import("./servidor");
      await rodarWebhooks();
    } catch (error) {
      // Nunca o segredo, o corpo nem a resposta: só o tipo do erro.
      console.error("[webhooks] Falha na passada", error instanceof Error ? error.name : "erro");
    } finally {
      if (!scheduler.stopped) { scheduler.timer = setTimeout(run, 60_000); scheduler.timer.unref(); }
    }
  };
  scheduler.timer = setTimeout(run, 15_000);
  scheduler.timer.unref();
}

export function stopWebhookScheduler() {
  const scheduler = state.__webhookScheduler;
  if (!scheduler) return;
  scheduler.stopped = true;
  if (scheduler.timer) clearTimeout(scheduler.timer);
  delete state.__webhookScheduler;
}
