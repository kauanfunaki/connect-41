// O relógio das regras da pasta (15/12/2026, FUN-1335, R4): de minuto em
// minuto, a passada da fila (`rodarRegrasDosArquivos`). Servidor persistente
// (standalone/EasyPanel), como o dos webhooks; a rota /api/cron/arquivos-regras
// acorda a mesma passada de fora. A reserva é por linha no banco, então as duas
// juntas não rodam a mesma execução duas vezes.

const state = globalThis as unknown as { __regrasDosArquivos?: { timer: ReturnType<typeof setTimeout> | null; stopped: boolean } };

export function regrasDosArquivosLigadas() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.ARQUIVOS_REGRAS_ENABLED !== "false";
}

export function startRegrasDosArquivosScheduler() {
  if (!regrasDosArquivosLigadas() || state.__regrasDosArquivos) return;
  const scheduler = { timer: null as ReturnType<typeof setTimeout> | null, stopped: false };
  state.__regrasDosArquivos = scheduler;
  const run = async () => {
    if (scheduler.stopped) return;
    try {
      const { rodarRegrasDosArquivos } = await import("./servidor");
      await rodarRegrasDosArquivos();
    } catch (error) {
      // Só o tipo do erro: nada do arquivo nem do conteúdo.
      console.error("[drive/regras] Falha na passada", error instanceof Error ? error.name : "erro");
    } finally {
      if (!scheduler.stopped) {
        scheduler.timer = setTimeout(run, 60_000);
        scheduler.timer.unref();
      }
    }
  };
  scheduler.timer = setTimeout(run, 20_000);
  scheduler.timer.unref();
}

export function stopRegrasDosArquivosScheduler() {
  const scheduler = state.__regrasDosArquivos;
  if (!scheduler) return;
  scheduler.stopped = true;
  if (scheduler.timer) clearTimeout(scheduler.timer);
  delete state.__regrasDosArquivos;
}
