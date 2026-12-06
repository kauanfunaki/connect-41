import type { ReactNode } from "react";

/**
 * A tela de um registro com conversa (06/12/2026, MEL-1138): a conversa à
 * esquerda e a ficha do registro num painel à direita — a solicitação, a
 * pendência ao cliente.
 *
 * A observação do Kauan, que é a regra daqui: a conversa que cresce não pode
 * descer levando a coluna da direita junto, esticada à toa ("isso acontece com
 * outras áreas do Connect"). Então, no computador:
 *
 * - a tela tem a altura da janela (quem usa põe esta peça num `PageContainer`
 *   com `lg:h-full lg:flex lg:flex-col`, como as caixas de conversa), e a
 *   conversa ocupa o que sobra abaixo do título; as mensagens rolam por dentro
 *   (`AreaDaConversa`) e a caixa de escrever fica parada embaixo;
 * - o painel fica no alto (`items-start`), com a altura do próprio conteúdo, e
 *   rola sozinho se passar da altura da tela — nunca estica com a conversa.
 *
 * Abaixo de 24rem de altura a página volta a rolar, em vez de espremer a
 * conversa. No celular, uma coisa embaixo da outra: a conversa, com no máximo
 * a altura da tela, e depois o painel.
 */
export function TelaDeConversa({ conversa, painel, rotulo = "Conversa" }: { conversa: ReactNode; painel: ReactNode; rotulo?: string }) {
  return (
    <div className="flex flex-col gap-4 lg:grid lg:min-h-96 lg:flex-1 lg:grid-cols-[1fr_auto] lg:grid-rows-1 lg:items-start lg:gap-5">
      <section
        aria-label={rotulo}
        className="relative flex min-h-96 min-w-0 max-h-svh flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--c41-shadow-xs)] lg:h-full lg:max-h-none"
      >
        {conversa}
      </section>
      <aside className="relative min-w-0 lg:w-80 lg:max-h-full lg:overflow-y-auto scroll-y xl:w-96">{painel}</aside>
    </div>
  );
}
