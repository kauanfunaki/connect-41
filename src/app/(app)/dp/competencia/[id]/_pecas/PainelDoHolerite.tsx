"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { Button } from "@/components/ui/Button";

/**
 * O holerite num painel ao lado da lista de pessoas (09/12/2026, MEL-1280,
 * escolha CF1): clicar na linha abre à direita, sem perder a lista; as setas
 * vão para a pessoa anterior e a próxima, e "Ajustar" abre o ajuste manual.
 * Antes o holerite abria embaixo de todas as tabelas (âncora #holerite). Abre
 * e fecha pela URL (`?holerite=`), então o voltar do navegador fecha.
 */
export function PainelDoHolerite({
  titulo,
  fecharHref,
  anteriorHref,
  proximaHref,
  ajustarHref,
  pdfHref,
  children,
}: {
  titulo: string;
  fecharHref: string;
  anteriorHref?: string;
  proximaHref?: string;
  ajustarHref?: string;
  pdfHref: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <SlideOver open onClose={() => router.push(fecharHref, { scroll: false })} title={titulo} width="max-w-3xl">
      <div className="flex min-h-full flex-col">
        <div className="flex-1">{children}</div>
        <div className="sticky -bottom-4 -mx-5 mt-5 flex flex-wrap items-center gap-2 border-t border-border bg-surface-elevated px-5 py-3">
          <Button href={anteriorHref ?? fecharHref} variant="secondary" size="sm" scroll={false} aria-disabled={!anteriorHref} tabIndex={anteriorHref ? undefined : -1} className={anteriorHref ? "" : "pointer-events-none opacity-[var(--c41-disabled-op)]"}>
            <ChevronLeft size={14} aria-hidden /> Anterior
          </Button>
          <Button href={proximaHref ?? fecharHref} variant="secondary" size="sm" scroll={false} aria-disabled={!proximaHref} tabIndex={proximaHref ? undefined : -1} className={proximaHref ? "" : "pointer-events-none opacity-[var(--c41-disabled-op)]"}>
            Próxima <ChevronRight size={14} aria-hidden />
          </Button>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <Button href={pdfHref} variant="ghost" size="sm" download>
              PDF
            </Button>
            {ajustarHref && (
              <Button href={ajustarHref} variant="primary" size="sm" scroll={false}>
                <SlidersHorizontal size={14} aria-hidden /> Ajustar
              </Button>
            )}
          </span>
        </div>
      </div>
    </SlideOver>
  );
}
