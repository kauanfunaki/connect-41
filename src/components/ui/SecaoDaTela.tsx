import { useId, type ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { AjudaDoCampo } from "@/components/ui/CampoForm";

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
 * - `ajuda` (18/12/2026, MEL-1473, lote 3): a explicação no "?" ao lado do
 *   título (a dica do app, `AjudaDoCampo`), no lugar do parágrafo. É o bloco
 *   das telas de configuração, que antes era o `SecaoDeConfiguracao`.
 * - `semCartao` (18/12/2026, MEL-1473, lote 3): a mesma seção sem a moldura,
 *   com o título maior (`text-section`), solto na página e com o cartão, a
 *   tabela ou a lista logo embaixo (12px abaixo do título). É o título de
 *   seção do portal, que antes era o `TituloDeSecao`.
 * - Dois blocos lado a lado na mesma altura (os Chamados): `className="h-full
 *   flex flex-col"` e o formulário de dentro com `flex-1`, para os rodapés
 *   ficarem na mesma linha.
 * - Não é a `ListaComTitulo`: aquela é a lista com a faixa de título e a
 *   contagem. Esta é o bloco de dados, texto e formulário.
 */
export function SecaoDaTela({
  titulo,
  descricao,
  ajuda,
  acao,
  id,
  semCartao = false,
  tabIndex,
  children,
  className = "",
}: {
  titulo: ReactNode;
  /** Uma ou duas frases sobre o que a seção faz, em `text-helper`. */
  descricao?: ReactNode;
  /** O que a seção faz, no "?" ao lado do título — não num parágrafo. */
  ajuda?: string;
  /** O botão da seção ("Editar", "+ Adicionar"), à direita do título. */
  acao?: ReactNode;
  id?: string;
  /** Sem o cartão: o título de seção solto na página (o do portal). */
  semCartao?: boolean;
  /** `-1` quando a seção é destino de um link `#…` que deve levar o foco. */
  tabIndex?: number;
  children?: ReactNode;
  className?: string;
}) {
  const gerado = useId();
  const idDoTitulo = `${id ?? gerado}-titulo`;
  const h2 = (
    <h2
      id={idDoTitulo}
      className={semCartao ? "font-display text-section font-semibold leading-tight text-fg" : "text-card-title font-semibold text-fg"}
    >
      {titulo}
    </h2>
  );
  const cabeca = (
    // Só com o título numa linha, a ação fica na altura do meio dele; com a
    // descrição embaixo, fica no alto.
    <div className={`flex flex-wrap ${descricao ? "items-start" : "items-center"} gap-x-3 gap-y-2${semCartao ? " mb-3" : ""}`}>
      <div className="min-w-0 flex-1 space-y-1">
        {ajuda ? (
          <div className="flex min-w-0 items-center gap-1.5">
            {h2}
            <AjudaDoCampo texto={ajuda} rotulo={typeof titulo === "string" ? titulo : "esta seção"} />
          </div>
        ) : (
          h2
        )}
        {descricao && <p className="text-helper text-fg-muted">{descricao}</p>}
      </div>
      {acao && <div className="flex flex-wrap items-center gap-2">{acao}</div>}
    </div>
  );
  if (semCartao) {
    return (
      <section id={id} tabIndex={tabIndex} aria-labelledby={idDoTitulo} className={`min-w-0 ${className}`.trim()}>
        {cabeca}
        {children}
      </section>
    );
  }
  return (
    <Card
      as="section"
      id={id}
      tabIndex={tabIndex}
      aria-labelledby={idDoTitulo}
      className={`min-w-0 scroll-mt-6 space-y-4 p-5 ${className}`.trim()}
    >
      {cabeca}
      {children}
    </Card>
  );
}
