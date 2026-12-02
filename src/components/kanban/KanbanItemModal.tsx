"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";

type Props = {
  children: React.ReactNode;
};

// Overlay estilo Trello sobre o quadro de Kanban — fecha com ESC, clique fora
// ou botão "X", sempre via router.back() (mantém o histórico e o estado do
// quadro por trás intactos, sem re-renderizar a rota /kanban/[id]).
//
// A moldura é a da `Modal`, com a mesma entrada (fundo que esmaece, painel que
// surge — 15/10/2026), mas não o componente: o detalhe da tarefa é uma tela de
// trabalho em altura cheia, com o fechar no canto e sem o título da janela.
export function KanbanItemModal({ children }: Props) {
  const router = useRouter();

  const close = useCallback(() => router.back(), [router]);
  const panelRef = useDialog(true, close);

  return (
    <div
      className="c41-esmaecer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto sm:overflow-hidden bg-black/60 sm:p-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) router.back();
      }}
    >
      {/* Sem `my-8`: o respiro já vem do `p-8` do container. Com os dois, o
          painel ganhava 32px de padding + 32px de margem em cima (64px, do
          tamanho da topbar) e a altura `100vh-4rem` consumia todo o resto —
          sobrava zero embaixo, e o modal encostava na borda inferior da tela.
          Agora os 4rem descontados são exatamente o padding do container, o
          que deixa 32px em cima e 32px embaixo. */}
      <div ref={panelRef} role="dialog" aria-modal="true" tabIndex={-1} aria-labelledby="titulo-da-tarefa" className="c41-surgir relative w-full min-h-full sm:min-h-0 sm:max-w-[94vw] xl:max-w-[1400px] bg-canvas sm:border sm:border-border sm:rounded-lg shadow-[var(--c41-shadow-lg)] sm:h-[calc(100vh-4rem)] overflow-y-auto lg:overflow-hidden">
        {/* O X mora na barra do topo da tarefa desde 02/12/2026 (melhoria-952,
            `BarraDaTarefa`), ao lado de Concluir, Capa e ⋯; o detalhe cuida
            dos recuos, para a capa encostar nas bordas da janela. */}
        <div className="sm:h-full sm:flex sm:flex-col sm:min-h-0">{children}</div>
      </div>
    </div>
  );
}
