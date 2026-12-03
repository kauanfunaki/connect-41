"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/Card";

/**
 * O casco do cartão da lista de chamados (03/12/2026, MEL-1010, alternativa
 * A): o painel da situação à esquerda, o chamado à direita e, no pé, com a
 * largura inteira, a faixa com o resto da atividade. "Ver atividade (N)" fica
 * no painel, embaixo do último acontecimento, e abre a faixa; começa fechado
 * (a regra de 08/10). Só o abre/fecha mora no navegador: o conteúdo vem pronto
 * do servidor.
 */
export function CascoDoCartao({ className, classeDoPainel, painel, quantos, resto, direita }: {
  className: string;
  classeDoPainel: string;
  /** A situação, os selos e o último acontecimento. */
  painel: React.ReactNode;
  /** Quantos acontecimentos há na faixa (os outros, fora o último). */
  quantos: number;
  resto: React.ReactNode;
  direita: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return <Card className={className}>
    <div className={classeDoPainel}>
      {painel}
      {quantos > 0 && <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(a => !a)}
        className="relative z-10 inline-flex w-fit items-center gap-1 rounded-md text-helper font-semibold text-fg-secondary hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
        Ver atividade ({quantos})<ChevronDown size={14} aria-hidden className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>}
    </div>
    {direita}
    {quantos > 0 && <div id={id} hidden={!aberto} className="relative z-10 border-t border-border bg-surface px-4 py-3 md:col-span-2">{resto}</div>}
  </Card>;
}
