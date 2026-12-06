"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * A lista de mensagens: abre no fim (a mais nova) e acompanha mensagem nova.
 * Antes de pintar (`useLayoutEffect`): a conversa aberta já aparece no fim, sem
 * mostrar o começo por um instante.
 *
 * `fim` é a mensagem mais nova: só quando ela muda a lista vai para o fim.
 * Mensagens antigas carregadas no topo (10/11/2026) não mexem no que a pessoa
 * está lendo: a rolagem compensa a altura que entrou em cima. A compensação é
 * feita à mão (`overflow-anchor: none`) porque o Safari não ancora sozinho, e
 * no Chrome a âncora do navegador somaria com a nossa.
 *
 * `relative`: o que é absoluto lá dentro (um `sr-only`) fica contido na área
 * que rola, em vez de esticar a página (14/10/2026).
 */
export function RolarParaOFim({ children, fim, className = "", ...aria }: { children: ReactNode; fim: string | null; className?: string; role?: string; "aria-label"?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const fimAntes = useRef<string | null | undefined>(undefined);
  const alturaAntes = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (fimAntes.current !== fim) el.scrollTop = el.scrollHeight;
    else el.scrollTop += el.scrollHeight - alturaAntes.current;
    fimAntes.current = fim;
    alturaAntes.current = el.scrollHeight;
  });
  return (
    <div ref={ref} {...aria} className={`relative overflow-y-auto scroll-y [overflow-anchor:none] ${className}`.trim()}>
      {children}
    </div>
  );
}

/**
 * A área das mensagens de uma conversa (06/12/2026, MEL-1140): ocupa o que
 * sobra entre o cabeçalho e a caixa de escrever, rola por dentro e abre no fim.
 * A conversa curta encosta embaixo, perto da caixa de escrever, como num app
 * de mensagem — margem automática, e não `justify-end`, que tiraria o começo de
 * uma conversa longa do alcance da rolagem.
 *
 * Quem usa põe a área numa coluna com altura (`flex-1 min-h-0` até a moldura
 * com altura da janela): sem isso ela cresce com as mensagens e a página volta
 * a rolar. Ver docs/DESIGN-SYSTEM-CONVERSA.md.
 */
export function AreaDaConversa({ fim, children, rotulo = "Mensagens" }: { fim: string | null; children: ReactNode; rotulo?: string }) {
  return (
    <RolarParaOFim fim={fim} role="log" aria-label={rotulo} className="flex flex-1 min-h-0 flex-col gap-2.5 bg-canvas/50 px-4 py-4 sm:px-5">
      <div aria-hidden className="mt-auto" />
      {children}
    </RolarParaOFim>
  );
}
