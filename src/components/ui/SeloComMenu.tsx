"use client";

import { ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/Popover";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";

/**
 * O selo da situação que abre o menu para mudá-la (17/12/2026, "A situação é o
 * botão", MEL-1416): muda-se a situação onde ela está escrita, na linha de meta
 * da ficha. O mesmo desenho do `Selo`, com a seta. Quem não pode mudar vê o
 * `Selo` comum. Ver docs/DESIGN-SYSTEM-CABECALHO.md.
 */
export function SeloComMenu({
  rotulo,
  tom,
  acao = "Mudar a situação",
  largura = 220,
  disabled = false,
  children,
}: {
  rotulo: string;
  tom: TomDoSelo;
  /** O que o menu faz: dica do selo e nome do menu. */
  acao?: string;
  largura?: number;
  disabled?: boolean;
  children: React.ComponentProps<typeof Popover>["children"];
}) {
  return (
    <Popover
      width={largura}
      aria-label={acao}
      trigger={({ open, toggle }) => (
        // 24px de alvo em volta do selo de 22 (WCAG 2.5.8), sem mexer na linha;
        // no toque, o `after` leva o alvo a 40px.
        <button
          type="button"
          onClick={toggle}
          disabled={disabled}
          aria-expanded={open}
          aria-label={`${rotulo}. ${acao}`}
          data-dica={acao}
          className="relative inline-flex min-h-6 items-center rounded-full transition-[filter] hover:brightness-95 disabled:opacity-[var(--c41-disabled-op)] dark:hover:brightness-125 max-sm:after:absolute max-sm:after:-inset-x-1 max-sm:after:-inset-y-2 max-sm:after:content-['']"
        >
          <Selo tom={tom} className="gap-1 pr-1.5">
            {rotulo}
            <ChevronDown size={12} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </Selo>
        </button>
      )}
    >
      {children}
    </Popover>
  );
}
