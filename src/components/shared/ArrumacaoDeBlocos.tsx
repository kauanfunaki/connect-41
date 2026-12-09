"use client";

import { Check, EyeOff, GripVertical, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";

// As peças do modo de edição de uma tela de blocos (07/12/2026, Notion 07/12,
// ponto 5 · A, MEL-1185). Nasceram no Início (`home/InicioEditavel.tsx`,
// escolha 11A de 15/10, 20/10/2026) e saíram de lá quando o Meu dia ganhou o
// mesmo modo (`tarefas/MeuDiaEditavel.tsx`): um padrão só para personalizar —
// a faixa "Editando…" com Restaurar padrão, Cancelar e Concluir; os blocos com
// o contorno tracejado, a alça para arrastar (ou mover pelas setas, com o foco
// nela), a engrenagem no bloco que tem ajuste e o olho para esconder. A regra
// escrita está em docs/DESIGN-SYSTEM-ARRUMACAO.md.

/** O item leva para `para` dentro da mesma lista; fora dos limites, nada muda. */
export function moverNaLista<K>(lista: readonly K[], de: number, para: number): K[] {
  if (de === para || de < 0 || para < 0 || de >= lista.length || para >= lista.length) return [...lista];
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item!);
  return nova;
}

/**
 * A faixa do modo de edição, presa no topo ao rolar. `z-10`, abaixo dos menus
 * do cabeçalho (o "+ Criar" do Início abre em `z-20`), e fundo opaco: o
 * `brand-subtle` é 10% de azul, e os blocos apareciam através dela (Notion
 * 07/12, ponto 21). A frase em `text-fg-secondary`, que se lê sobre o azul.
 */
export function FaixaDaArrumacao({
  titulo,
  texto,
  pendente,
  aviso,
  onRestaurar,
  onCancelar,
  onConcluir,
}: {
  /** "Editando o Início", "Editando o Meu dia". */
  titulo: string;
  texto: React.ReactNode;
  pendente: boolean;
  /** O que a última ação fez, para o leitor de tela. */
  aviso: string;
  onRestaurar: () => void;
  onCancelar: () => void;
  onConcluir: () => void;
}) {
  return (
    <div role="region" aria-label={titulo} className="sticky top-2 z-10 mb-4 rounded-lg bg-surface shadow-[var(--c41-shadow-sm)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-brand/30 bg-brand-subtle px-4 py-2.5">
        <SlidersHorizontal size={16} className="flex-shrink-0 text-brand" aria-hidden />
        <p className="font-semibold text-fg">{titulo}</p>
        <p className="min-w-0 text-fs-2 text-fg-secondary">{texto}</p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onRestaurar} disabled={pendente}>
            <RotateCcw size={13} /> Restaurar padrão
          </Button>
          <Button variant="secondary" size="sm" onClick={onCancelar} disabled={pendente}>
            Cancelar
          </Button>
          <Button size="sm" onClick={onConcluir} loading={pendente} loadingLabel="Salvando…">
            <Check size={13} /> Concluir
          </Button>
        </div>
        <p className="sr-only" aria-live="polite">
          {aviso}
        </p>
      </div>
    </div>
  );
}

/** As classes dos botões pequenos do cabeçalho do bloco (alça, engrenagem, olho). */
export const BOTAO_DO_BLOCO =
  "inline-flex size-7 flex-shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-surface hover:text-fg";

/**
 * As classes da moldura do bloco na edição (09/12/2026, BUG-1285). O
 * contorno é borda tracejada DENTRO da caixa, e não mais `outline` com
 * `outline-offset`, que desenhava 4 px para fora: na grade, os contornos de
 * blocos vizinhos se encostavam e se sobrepunham. Com a borda por dentro, o
 * respiro entre dois contornos é o `gap` da própria grade, o mesmo de fora da
 * edição. O `p-2` e o `gap-2` afastam o cabeçalho do cartão e o cartão do
 * contorno, e o topo colorido dos painéis aparece inteiro. Em `flex-col`, e o
 * conteúdo cresce (`*:flex-1`): na grade de painéis (`items-stretch`) os
 * cartões de uma fileira ficam da mesma altura, como fora da edição.
 */
export const MOLDURA_DO_BLOCO = "flex min-w-0 flex-col gap-2 rounded-lg border-2 border-dashed border-brand/40 p-2";

/**
 * Um bloco no modo de edição: o contorno tracejado, o cabeçalho com a alça, o
 * nome, a engrenagem (quando o bloco tem ajuste) e o olho. O conteúdo fica à
 * vista, sem clique (`inert`): na edição, o bloco é para arrumar. Sem o
 * cadeado desde 09/12/2026 (MEL-1282): saiu o padrão do setor do Meu dia, o
 * único que fixava bloco.
 */
export function BlocoArrumavel({
  rotulo,
  arrastando,
  aceitaArraste,
  onArrastar,
  onPassarPorCima,
  onSoltar,
  onMover,
  onEsconder,
  ajuste,
  vazio,
  children,
}: {
  rotulo: string;
  /** Este bloco é o que está sendo arrastado. */
  arrastando: boolean;
  /** O bloco arrastado é da mesma faixa (só se troca de lugar dentro dela). */
  aceitaArraste: boolean;
  onArrastar: () => void;
  onPassarPorCima: () => void;
  onSoltar: () => void;
  /** Pelas setas, com o foco na alça: -1 sobe, 1 desce. */
  onMover: (passo: -1 | 1) => void;
  onEsconder?: () => void;
  /** A engrenagem do bloco, quando ele tem ajuste. */
  ajuste?: React.ReactNode;
  /** A frase quando o bloco não tem o que mostrar (o que acabou de voltar aparece ao concluir). */
  vazio: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onArrastar();
      }}
      onDragOver={(e) => {
        if (!aceitaArraste) return;
        e.preventDefault();
        onPassarPorCima();
      }}
      onDrop={(e) => e.preventDefault()}
      onDragEnd={onSoltar}
      className={`${MOLDURA_DO_BLOCO} transition-opacity ${arrastando ? "opacity-50" : ""}`}
    >
      <div className="flex items-center gap-2 rounded-md bg-brand-subtle px-2 py-1.5">
        <button
          type="button"
          onKeyDown={(e) => {
            const passo = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
            if (!passo) return;
            e.preventDefault();
            onMover(passo);
            // A linha muda de lugar no DOM; o foco segue a alça dela.
            const alvo = e.currentTarget;
            requestAnimationFrame(() => alvo.focus());
          }}
          aria-label={`Mudar a ordem de ${rotulo}: setas`}
          className={`${BOTAO_DO_BLOCO} cursor-grab active:cursor-grabbing`}
        >
          <GripVertical size={16} />
        </button>
        <span className="min-w-0 flex-1 truncate text-fs-2 font-semibold text-fg">{rotulo}</span>
        {ajuste}
        {onEsconder && (
          <button type="button" onClick={onEsconder} aria-label={`Esconder ${rotulo}`} data-dica="Esconder" className={BOTAO_DO_BLOCO}>
            <EyeOff size={15} />
          </button>
        )}
      </div>
      <div inert className="pointer-events-none flex flex-1 select-none flex-col *:flex-1">
        {children ?? <p className="px-4 py-6 text-fs-2 text-fg-muted">{vazio}</p>}
      </div>
    </div>
  );
}
