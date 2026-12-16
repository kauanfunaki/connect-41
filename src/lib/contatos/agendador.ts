// O relógio da importação dos contatos do Acessórias (16/12/2026, FUN-1372): de
// minuto em minuto, a passada de `rodarImportacoesDeContatos`. A ação da tela já
// dispara a primeira na hora; o relógio retoma a que parou no meio (deploy,
// queda) e a que passou do orçamento. A reserva é por linha no banco.

const state = globalThis as unknown as { __importacaoDeContatos?: { timer: ReturnType<typeof setTimeout> | null } };

export function startImportacaoDeContatosScheduler() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build" || state.__importacaoDeContatos) return;
  const scheduler = { timer: null as ReturnType<typeof setTimeout> | null };
  state.__importacaoDeContatos = scheduler;
  const run = async () => {
    try {
      const { rodarImportacoesDeContatos } = await import("./acessoriasServidor");
      await rodarImportacoesDeContatos();
    } catch (error) {
      // Só o tipo do erro: nada de nome nem de e-mail.
      console.error("[contatos/acessorias] Falha na passada", error instanceof Error ? error.name : "erro");
    } finally {
      scheduler.timer = setTimeout(run, 60_000);
      scheduler.timer.unref();
    }
  };
  scheduler.timer = setTimeout(run, 30_000);
  scheduler.timer.unref();
}
