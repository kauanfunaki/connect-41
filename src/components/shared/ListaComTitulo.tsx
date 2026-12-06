import type { ReactNode } from "react";
import { Contador } from "@/components/ui/Contador";

/**
 * A lista em cartão com a linha de título (06/12/2026, MEL-1139, Arquivos):
 * à esquerda o nome da lista e quantos itens ela tem, no `Contador`; à direita
 * a ação que cria um item dela ("+ Nova pasta"). A ação mora com a lista que
 * ela muda, e não na barra do alto da tela, ao lado da busca.
 *
 * - `children` é a lista sem moldura (`<ul className="divide-y divide-border">`)
 *   ou o `EmptyState`: o vazio fica na mesma moldura, embaixo do título, e a
 *   ação continua à vista (regra da lista vazia, DESIGN-SYSTEM-VAZIO.md).
 * - `contagem` é o total da lista, não o da página; `rotuloDaContagem` é o que
 *   o leitor de tela ouve ("4 pastas"), porque o número sozinho não diz o quê.
 *
 * Regra escrita em docs/DESIGN-SYSTEM-LISTA-COM-TITULO.md.
 */
export function ListaComTitulo({
  titulo,
  contagem,
  rotuloDaContagem,
  acao,
  children,
  className = "",
}: {
  titulo: string;
  contagem?: number;
  rotuloDaContagem?: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={titulo} className={`bg-surface border border-border rounded-lg shadow-xs ${className}`.trim()}>
      <div className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 rounded-t-lg border-b border-border bg-surface-2 px-3 py-1.5">
        <h2 className="min-w-0 break-words text-ui font-semibold text-fg">{titulo}</h2>
        {contagem !== undefined && (
          <span className="inline-flex">
            <span aria-hidden className="inline-flex">
              <Contador valor={contagem} teto={Number.MAX_SAFE_INTEGER} />
            </span>
            <span className="sr-only">{rotuloDaContagem ?? String(contagem)}</span>
          </span>
        )}
        {acao && <div className="ml-auto flex flex-wrap items-center gap-2">{acao}</div>}
      </div>
      {children}
    </section>
  );
}
