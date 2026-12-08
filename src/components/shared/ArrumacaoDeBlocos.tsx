"use client";

import { Check, EyeOff, GripVertical, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CadeadoDoCampo } from "@/components/ui/CampoForm";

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
 * Um bloco no modo de edição: o contorno tracejado, o cabeçalho com a alça, o
 * nome, a engrenagem (quando o bloco tem ajuste) e o olho — ou o cadeado, no
 * bloco que o padrão do setor fixou. O conteúdo fica à vista, sem clique
 * (`inert`): na edição, o bloco é para arrumar.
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
  fixo,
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
  /** O bloco fixo no padrão do setor: o cadeado com o motivo, no lugar do olho. */
  fixo?: string;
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
      className={`min-w-0 rounded-lg outline-dashed outline-2 outline-offset-2 outline-brand/40 transition-opacity ${arrastando ? "opacity-50" : ""}`}
    >
      <div className="flex items-center gap-2 rounded-t-lg bg-brand-subtle px-2 py-1.5">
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
        {fixo ? (
          <CadeadoDoCampo motivo={fixo} rotulo={rotulo} />
        ) : (
          onEsconder && (
            <button type="button" onClick={onEsconder} aria-label={`Esconder ${rotulo}`} data-dica="Esconder" className={BOTAO_DO_BLOCO}>
              <EyeOff size={15} />
            </button>
          )
        )}
      </div>
      <div inert className="pointer-events-none select-none">
        {children ?? <p className="px-4 py-6 text-fs-2 text-fg-muted">{vazio}</p>}
      </div>
    </div>
  );
}
