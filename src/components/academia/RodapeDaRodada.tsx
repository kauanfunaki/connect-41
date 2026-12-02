"use client";

import { RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

/** O que a tela do teste pendura no rodapé de uma rodada (lógica, digitação, atalhos). */
export type AcoesDaRodada = {
  onCancelar?: () => void;
  /** Só no Treino livre: o Valendo é uma tentativa por dia (MEL-943). */
  onReiniciar?: () => void;
  /** O `title` do Cancelar — no Valendo, explica que a tentativa volta. */
  dicaDoCancelar?: string;
};

/**
 * O rodapé de uma rodada (MEL-943, 02/12/2026, desenho P6-G): Cancelar e
 * Reiniciar à esquerda, o envio à direita, na mesma linha. Antes o Cancelar
 * ficava sozinho acima da rodada e o envio no canto do cabeçalho, um em cima
 * do outro. Durante o envio, os dois da esquerda travam para não desfazer a
 * rodada com o pedido no meio do caminho.
 */
export function RodapeDaRodada({
  acoes,
  enviando,
  children,
}: {
  acoes?: AcoesDaRodada;
  enviando: boolean;
  /** O botão de envio ("Finalizar", "Enviar respostas"). */
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {acoes?.onCancelar && (
          <Button variant="secondary" onClick={acoes.onCancelar} disabled={enviando} title={acoes.dicaDoCancelar} className="min-h-11 sm:min-h-0">
            <X size={14} aria-hidden /> Cancelar
          </Button>
        )}
        {acoes?.onReiniciar && (
          <Button variant="ghost" onClick={acoes.onReiniciar} disabled={enviando} className="min-h-11 sm:min-h-0">
            <RotateCcw size={14} aria-hidden /> Reiniciar
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}
