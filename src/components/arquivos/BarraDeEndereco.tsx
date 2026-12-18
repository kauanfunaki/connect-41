import { Fragment } from "react";
import Link from "next/link";
import { ArrowUp, ChevronRight, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { BreadcrumbItem } from "@/components/shared/Breadcrumb";

/**
 * A barra de endereço dos Arquivos (17/12/2026, MEL-1418), como a do Explorador:
 * o botão que sobe uma pasta e o caminho inteiro, com cada pasta clicável.
 * Fica colada na lista. A trilha solta no alto da página passava despercebida, e
 * a equipe voltava pelo menu lateral, recomeçando da lista de empresas.
 *
 * Desde 18/12/2026 (MEL-1476, D3) o botão diz "Subir", que é o que ele faz:
 * "Voltar" parecia o voltar do navegador, que leva à tela anterior.
 */
export function BarraDeEndereco({ subir, itens }: { subir: { href: string; para: string } | null; itens: BreadcrumbItem[] }) {
  return (
    <div className="flex min-w-0 flex-auto items-center gap-3">
      {subir && (
        <Button href={subir.href} variant="secondary" size="sm" className="shrink-0" data-dica={`Subir para ${subir.para}`} aria-label={`Subir para ${subir.para}`}>
          <ArrowUp size={14} aria-hidden /> Subir
        </Button>
      )}
      <nav aria-label="Caminho da pasta" className="min-w-0">
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-ui">
          {itens.map((item, i) => {
            const ultimo = i === itens.length - 1;
            return (
              <Fragment key={`${i}-${item.label}`}>
                {i > 0 && (
                  <li aria-hidden className="inline-flex text-fg-muted">
                    <ChevronRight size={14} />
                  </li>
                )}
                <li className="inline-flex min-w-0 items-center gap-1.5">
                  {i === 0 && <FolderOpen size={15} aria-hidden className="shrink-0 text-brand" />}
                  {item.href && !ultimo ? (
                    <Link href={item.href} data-dica={item.label} className="max-w-56 truncate c41-cortavel rounded-sm px-1 py-0.5 text-fg-secondary hover:bg-surface-hover hover:text-fg">
                      {item.label}
                    </Link>
                  ) : (
                    <span aria-current="page" data-dica={item.label} className="max-w-72 truncate c41-cortavel px-1 py-0.5 font-semibold text-fg">
                      {item.label}
                    </span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
