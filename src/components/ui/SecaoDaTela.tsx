import { useId, type ReactNode } from "react";
import { Card } from "@/components/ui/Card";

/**
 * Uma seção da tela de detalhe ou de configuração (10/12/2026, MEL-1322): o
 * `Card as="section"` com respiro `p-5`, o título `<h2>` em `text-card-title`
 * ligado pelo `aria-labelledby`, a linha de descrição opcional embaixo dele, a
 * ação da seção à direita do título e o conteúdo a `space-y-4`.
 *
 * Era a montagem que cada tela repetia à mão (o Estoque, os Setores, a
 * Cobrança, o Backup), com o título ora em `text-section`, ora em
 * `text-card-title`, e o `id` do título escrito duas vezes. Receita "Detalhe
 * ou configuração em seções" em docs/DESIGN-SYSTEM-RECEITAS.md.
 *
 * - `id` vai na `<section>` (para o link `#…` e o `scroll-mt`); sem ele, o
 *   título ganha um id gerado.
 * - Não é a `ListaComTitulo`: aquela é a lista com a faixa de título e a
 *   contagem. Esta é o bloco de dados, texto e formulário.
 */
export function SecaoDaTela({
  titulo,
  descricao,
  acao,
  id,
  children,
  className = "",
}: {
  titulo: ReactNode;
  /** Uma ou duas frases sobre o que a seção faz, em `text-helper`. */
  descricao?: ReactNode;
  /** O botão da seção ("Editar", "+ Adicionar"), à direita do título. */
  acao?: ReactNode;
  id?: string;
  children?: ReactNode;
  className?: string;
}) {
  const gerado = useId();
  const idDoTitulo = `${id ?? gerado}-titulo`;
  return (
    <Card as="section" id={id} aria-labelledby={idDoTitulo} className={`min-w-0 space-y-4 p-5 ${className}`.trim()}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id={idDoTitulo} className="text-card-title font-semibold text-fg">
            {titulo}
          </h2>
          {descricao && <p className="text-helper text-fg-muted">{descricao}</p>}
        </div>
        {acao && <div className="flex flex-wrap items-center gap-2">{acao}</div>}
      </div>
      {children}
    </Card>
  );
}
