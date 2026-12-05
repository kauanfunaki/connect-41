"use client";

import { useRef } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { useLigacoesSemPontaSolta } from "@/components/ui/ligacaoDasEtapas";

export type EtapaNumerada = {
  chave: string;
  rotulo: string;
  href: string;
  /** Vira o `title` do link: o que se faz nesta etapa. */
  resumo?: string;
};

/**
 * As etapas de um trabalho em ordem, como links numerados (03/11/2026, para
 * o de-para e lançamentos do Contábil; o desenho é o das etapas do SPED
 * ICMS/IPI no SPED Fiscal). As anteriores à atual aparecem como
 * percorridas: o ✓ só diz a ordem do trabalho, não que a etapa foi aceita.
 *
 * Quebra de linha (04/12/2026, BUG-1075): a ligação fica **depois** de cada
 * etapa e a do fim da linha some (`useLigacoesSemPontaSolta`) — cada linha
 * nova começava com um traço solto (as 7 do SPED Contábil). No celular, a
 * fileira compacta: só os números, ligados, e o nome da etapa atual embaixo,
 * como no `Stepper`; eram 4 linhas de etapas antes do conteúdo.
 */
export function EtapasNumeradas({ etapas, atual, "aria-label": rotulo }: { etapas: EtapaNumerada[]; atual: string; "aria-label": string }) {
  const fileira = useRef<HTMLOListElement>(null);
  useLigacoesSemPontaSolta(fileira, etapas.map((e) => e.chave).join("|"));
  const indiceAtual = etapas.findIndex((e) => e.chave === atual);
  const etapaAtual = etapas[indiceAtual];

  function link(e: EtapaNumerada, i: number, comRotulo: boolean) {
    const esta = e.chave === atual;
    const antes = i < indiceAtual;
    return (
      <Link
        href={e.href}
        aria-current={esta ? "step" : undefined}
        aria-label={comRotulo ? undefined : `${i + 1}. ${e.rotulo}`}
        title={e.resumo}
        className={`group flex items-center gap-2 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-brand ${comRotulo ? "py-1 pl-1 pr-3" : "p-0.5"} ${esta ? "bg-brand-subtle" : "hover:bg-surface-hover"}`}
      >
        <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] text-helper font-semibold ${
          esta ? "border-brand-solid bg-brand-solid text-on-brand" : antes ? "border-brand text-brand" : "border-border-strong text-fg-secondary"
        }`}>
          {antes ? <Check size={14} aria-hidden /> : i + 1}
        </span>
        {comRotulo && <span className={`text-ui font-semibold whitespace-nowrap ${esta ? "text-fg" : "text-fg-secondary group-hover:text-fg"}`}>{e.rotulo}</span>}
      </Link>
    );
  }

  // A ligação depois da etapa `i`, na cor da marca quando a seguinte já foi alcançada.
  function ligacao(i: number, naCompacta: boolean) {
    const alcancada = i + 1 <= indiceAtual;
    return (
      <span
        aria-hidden
        data-ligacao={naCompacta ? undefined : ""}
        className={`h-px ${naCompacta ? "mx-0.5 min-w-1 flex-1" : "mx-2 w-6 sm:w-10"} ${alcancada ? "bg-brand" : "bg-border-strong"}`}
      />
    );
  }

  return (
    <nav aria-label={rotulo} className="mb-6">
      <div className="sm:hidden">
        <ol className="flex items-center">
          {etapas.map((e, i) => (
            <li key={e.chave} className={`flex items-center ${i < etapas.length - 1 ? "flex-1" : ""}`}>
              {link(e, i, false)}
              {i < etapas.length - 1 && ligacao(i, true)}
            </li>
          ))}
        </ol>
        {etapaAtual && (
          <p className="mt-2 text-ui">
            <span className="font-semibold text-fg">{etapaAtual.rotulo}</span>
            <span className="text-fg-muted">
              {" "}
              · etapa {indiceAtual + 1} de {etapas.length}
            </span>
          </p>
        )}
      </div>
      <ol ref={fileira} className="hidden sm:flex flex-wrap items-center gap-y-2">
        {etapas.map((e, i) => (
          <li key={e.chave} className="flex items-center">
            {link(e, i, true)}
            {i < etapas.length - 1 && ligacao(i, false)}
          </li>
        ))}
      </ol>
    </nav>
  );
}
