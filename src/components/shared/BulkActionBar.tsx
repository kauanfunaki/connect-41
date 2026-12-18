"use client";

import { Button } from "@/components/ui/Button";
type Props = {
  count: number;
  onClear: () => void;
  children: React.ReactNode;
  /**
   * O alcance da seleção, ao lado do contador — numa lista paginada, "nesta
   * página" (Contas a pagar e a receber, 13/11/2026): a caixa do cabeçalho
   * marca a página, e as outras páginas não entram no lote.
   */
  alcance?: React.ReactNode;
  /**
   * A barra no topo da lista, no lugar da barra do casco, em vez de flutuar
   * embaixo da tela (18/12/2026, MEL-1476, decisão F1 dos Arquivos): o lote
   * fica onde o olho está, como no Explorador. Quem usa troca o conteúdo da
   * `BarraDoCasco` por esta barra enquanto há seleção. Regra em
   * docs/DESIGN-SYSTEM-TABELAS.md.
   */
  noTopo?: boolean;
  /** Algo antes do contador, na barra do topo: a caixa que marca e desmarca tudo. */
  antes?: React.ReactNode;
};

export function BulkActionBar({ count, onClear, children, alcance, noTopo = false, antes }: Props) {
  if (count === 0) return null;

  const contador = (
    <span aria-live="polite" className="text-label font-semibold text-fg whitespace-nowrap">
      {count} selecionado{count !== 1 ? "s" : ""}
      {alcance && <span className="font-normal text-fg-muted"> {alcance}</span>}
    </span>
  );

  if (noTopo) {
    return (
      <div role="region" aria-label="Ações com os selecionados" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        {antes}
        {contador}
        <div className="hidden sm:block w-px h-5 bg-border flex-shrink-0" />
        <div className="flex flex-wrap items-center gap-2">{children}</div>
        <Button variant="ghost" size="sm" className="ml-auto flex-shrink-0" onClick={onClear}>
          Limpar
        </Button>
      </div>
    );
  }

  return (
    // Centralizada por translate a partir de sm. No celular ela não cabe
    // centralizada: presa às duas margens e com `flex-wrap`, o conteúdo quebra
    // em linhas em vez de sair pelos lados da tela — antes, "Excluir" e
    // "Limpar" ficavam fora do viewport e a seleção virava um beco sem saída.
    // Região com nome e contador anunciado: quem usa leitor de tela marca uma
    // caixa e não "vê" a barra surgir embaixo — ouve "3 selecionados".
    <div
      role="region"
      aria-label="Ações com os selecionados"
      className="fixed bottom-4 sm:bottom-6 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 bg-surface-elevated border border-brand/30 rounded-lg shadow-lg px-4 py-3"
    >
      {contador}
      <div className="hidden sm:block w-px h-5 bg-border flex-shrink-0" />
      <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>
      {/* Revisão de 05/10: botão não é link — era texto cinza. */}
      <Button
        variant="ghost"
        size="sm"
        className="sm:ml-1 flex-shrink-0"
        onClick={onClear}
      >
        Limpar
      </Button>
    </div>
  );
}
