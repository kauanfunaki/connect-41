"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { LinkSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";

/**
 * O cabeçalho que ordena a lista pela coluna, como no Explorador do Windows
 * (17/12/2026, MEL-1418): um clique ordena, outro inverte. É link — a ordem mora
 * na URL, e o servidor devolve a lista pronta, com a página certa.
 */
export function CabecalhoQueOrdena({
  rotulo,
  href,
  sentido,
  className = "",
}: {
  rotulo: string;
  /** A tela com a próxima ordem desta coluna. */
  href: string;
  /** O sentido atual, quando a lista está por esta coluna. */
  sentido: "asc" | "desc" | null;
  className?: string;
}) {
  const Seta = sentido === "desc" ? ArrowDown : ArrowUp;
  return (
    <th className={className} aria-sort={sentido ? (sentido === "asc" ? "ascending" : "descending") : "none"}>
      <LinkSemRecarregar href={href} className="group/ordem inline-flex items-center gap-1 rounded-sm hover:text-fg">
        {rotulo}
        <Seta size={12} aria-hidden className={sentido ? "" : "opacity-0 transition-opacity group-hover/ordem:opacity-60 group-focus-visible/ordem:opacity-60"} />
      </LinkSemRecarregar>
    </th>
  );
}
