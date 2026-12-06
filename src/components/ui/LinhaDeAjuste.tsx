"use client";

import { useId } from "react";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { Switch } from "@/components/ui/Switch";

/**
 * Uma linha de uma lista de ajustes (06/12/2026, MEL-1143, escolha B do Kauan
 * para o prêmio do mês da Academia): o título com o "?" à esquerda, o
 * interruptor à direita e, ligado, o campo embaixo. Desligado, o campo some e
 * fica uma linha curta dizendo o que isso quer dizer.
 *
 * Vai empilhada numa lista com borda e divisória
 * (`divide-y divide-border rounded-lg border border-border`). Quem usa guarda
 * o valor do campo enquanto desligado: religar devolve o que estava escrito.
 *
 * Regra em docs/DESIGN-SYSTEM-FORMULARIOS.md ("Lista de ajustes").
 */
export function LinhaDeAjuste({
  titulo,
  dica,
  ligado,
  aoMudar,
  desligado,
  acao,
  disabled = false,
  children,
}: {
  titulo: string;
  /** Quem ganha, para que serve: vai no "?" ao lado do título. */
  dica?: string;
  ligado: boolean;
  aoMudar: (ligado: boolean) => void;
  /** A linha curta embaixo do título quando desligado ("Sem prêmio neste mês"). */
  desligado?: string;
  /** À direita, acima do campo, quando ligado (o contador de caracteres). */
  acao?: React.ReactNode;
  disabled?: boolean;
  /** O campo, que só aparece ligado. */
  children?: React.ReactNode;
}) {
  const id = useId();
  const idDoTitulo = `${id}-titulo`;
  const idDoEstado = `${id}-estado`;
  return (
    <div role="group" aria-labelledby={idDoTitulo} className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span id={idDoTitulo} className="text-label font-semibold text-fg">
              {titulo}
            </span>
            {dica && <AjudaDoCampo texto={dica} rotulo={titulo} />}
          </div>
          {!ligado && desligado && (
            <p id={idDoEstado} className="mt-0.5 text-helper text-fg-muted">
              {desligado}
            </p>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-3">
          {ligado && acao}
          <Switch
            checked={ligado}
            onCheckedChange={aoMudar}
            disabled={disabled}
            aria-label={titulo}
            aria-describedby={!ligado && desligado ? idDoEstado : undefined}
            className="[@media(pointer:coarse)]:py-2.5"
          />
        </div>
      </div>
      {ligado && children}
    </div>
  );
}
