import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

/**
 * O "Carregando…" da tela (18/12/2026, MEL-1473, lote 3): a frase que diz o
 * que está sendo lido, com `role="status"` para o leitor de tela avisar. Era
 * escrito à mão em cada tela, num `<p>` com papel e cor próprios, e o motor
 * fiscal tinha duas cópias (`CarregandoLeitura` e `CarregandoLeituraPesada`),
 * que agora chamam esta peça.
 *
 * - `linha` (padrão): a frase solta, em `text-ui` secundário — o fallback de
 *   um `Suspense` que troca uma parte da tela.
 * - `bloco`: a frase com o giro, numa caixa de apoio — a leitura que demora
 *   (mais de alguns segundos), em que a pessoa precisa ver que algo anda.
 *
 * Escreva o que está sendo lido ("Carregando o acervo…"), não só
 * "Carregando…". Esqueleto de página continua sendo o `ListPageSkeleton` e o
 * `SkeletonParts`; a barra que corre sob o título, a `BarraAndando`.
 * Regra em docs/DESIGN-SYSTEM-VAZIO.md.
 */
export function Carregando({
  children,
  aparencia = "linha",
  className = "",
}: {
  /** A frase: o que está sendo lido e, na leitura longa, quanto pode demorar. */
  children: ReactNode;
  aparencia?: "linha" | "bloco";
  className?: string;
}) {
  if (aparencia === "bloco") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center gap-3 rounded-md border border-border bg-surface-2 px-4 py-5 text-ui text-fg-secondary ${className}`.trim()}
      >
        <Loader2 className="size-4 flex-shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
        <span>{children}</span>
      </div>
    );
  }
  return (
    <p role="status" aria-live="polite" className={`text-ui text-fg-secondary ${className}`.trim()}>
      {children}
    </p>
  );
}
