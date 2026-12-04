import type { ReactNode } from "react";
import Link from "next/link";

/**
 * O casco da lista com a barra no topo (revisão de 05/10/2026, opção B
 * escolhida pelo Kauan): à esquerda quantos itens a lista tem — e o total,
 * quando é dinheiro —; à direita a busca e o botão Filtros, com as etiquetas
 * do que está filtrado. Substitui a fileira em que o Filtros ficava sozinho
 * entre o topo da tela e a tabela.
 *
 * - No computador, barra e tabela são um cartão só: o casco desenha borda,
 *   fundo e sombra, e a tabela de dentro (`TabelaNoDesktop padrao` ou o div
 *   `.c41-tabela` escrito à mão) perde os dela (globals.css, `.c41-casco`).
 * - No celular a tabela vira cartões soltos (`CartoesNoCelular`), então a
 *   barra fica num cartão próprio em cima deles.
 * - A lista vazia entra no mesmo casco: a barra continua à vista, e é nela que
 *   se tira o filtro que esvaziou a lista.
 *
 * Quando **não** usar: filtro que comanda a tela inteira (DRE, painel da
 * Gestão, relatórios) e lista em cartões sem tabela — ali o Filtros segue
 * fora de casco.
 */
export function CascoDaTabela({
  contagem,
  total,
  fora,
  busca,
  filtros,
  acoes,
  children,
  className = "",
  buscaAEsquerda = false,
  lote,
  recortes,
}: {
  /**
   * O filtro rápido da lista (02/12/2026, melhoria-958): um `SegmentedControl`
   * com a contagem de cada recorte, na frente da busca. Recorte que troca o
   * que a lista mostra, com a contagem, é aba, não isto: as Transferências o
   * usaram de 02/12 a 04/12/2026 e voltaram às abas (Ajustes Gerais 2, ponto
   * 12). No celular, se não couber, rola de lado em vez de quebrar os
   * segmentos.
   */
  recortes?: ReactNode;
  /**
   * A barra do lote (26/11/2026, melhoria-813): com linha marcada, a barra do
   * casco vira "3 selecionadas · Limpar · …ação" no mesmo lugar, em vez de uma
   * barra solta acima da tabela. A busca e o Filtros saem enquanto há seleção.
   * Sem seleção, passe `undefined` e a barra volta a ser a de sempre.
   */
  lote?: ReactNode;
  /** "38 contas" — o que a lista tem agora, já com os filtros. Ver `contarItens`. */
  contagem?: ReactNode;
  /** O valor somado da lista, quando ela é de dinheiro. */
  total?: ReactNode;
  /** O que a lista esconde por padrão (os inativos), ao lado da contagem. Ver `ForaDaLista`. */
  fora?: ReactNode;
  busca?: ReactNode;
  /** O `FiltrosDaTela` com `naBarra` — o botão e as etiquetas. */
  filtros?: ReactNode;
  /** Ação da lista inteira (ex.: período, exportar), à direita dos filtros. */
  acoes?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Busca na frente, ocupando o espaço livre, e a contagem à direita (27/10/2026, como em Chamados). */
  buscaAEsquerda?: boolean;
}) {
  if (lote) return (
    <div className={`c41-casco ${className}`.trim()}>
      <div
        role="region"
        aria-label="Ações com as selecionadas"
        className="c41-casco-barra flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[52px] px-4 py-2.5 mb-2 bg-brand-subtle border border-brand/30 rounded-lg shadow-xs text-ui"
      >
        {lote}
      </div>
      {children}
    </div>
  );
  const temResumo = Boolean(contagem || total || fora);
  const temControles = Boolean(busca || filtros || acoes);
  // `p-0.5 -m-0.5`: a folga para o anel de foco do segmento não ser cortado
  // pela rolagem lateral.
  const blocoDosRecortes = recortes ? <div className="max-w-full overflow-x-auto p-0.5 -m-0.5">{recortes}</div> : null;
  const resumo = temResumo && (
    <p className={`flex flex-wrap items-baseline gap-x-2 min-w-0 text-ui${buscaAEsquerda ? " ml-auto" : ""}`}>
      {contagem && <span className="font-semibold text-fg">{contagem}</span>}
      {total && <span className="text-fg-muted tabular-nums">{total}</span>}
      {fora}
    </p>
  );
  if (buscaAEsquerda) return (
    <div className={`c41-casco ${className}`.trim()}>
      <div className="c41-casco-barra flex flex-wrap items-center gap-x-4 gap-y-2 min-h-[52px] px-4 py-2.5 mb-2 bg-surface border border-border rounded-lg shadow-xs">
        {blocoDosRecortes}
        {busca && <div className="flex-1 min-w-52 max-w-md">{busca}</div>}
        {(filtros || acoes) && <div className="flex flex-wrap items-center gap-2 min-w-0">{filtros}{acoes}</div>}
        {resumo}
      </div>
      {children}
    </div>
  );
  return (
    <div className={`c41-casco ${className}`.trim()}>
      <div className="c41-casco-barra flex flex-wrap items-center gap-x-4 gap-y-2 min-h-[52px] px-4 py-2.5 mb-2 bg-surface border border-border rounded-lg shadow-xs">
        {blocoDosRecortes}
        {temResumo && (
          <p className="flex flex-wrap items-baseline gap-x-2 min-w-0 text-ui">
            {contagem && <span className="font-semibold text-fg">{contagem}</span>}
            {total && <span className="text-fg-muted tabular-nums">{total}</span>}
            {fora}
          </p>
        )}
        {temControles && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 min-w-0">
            {busca}
            {filtros}
            {acoes}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * "· 12 inativas ocultas · Mostrar todas", ao lado da contagem (25/11/2026,
 * melhoria-814): era uma frase acima da tabela, fora dela ("12 empresas
 * inativas ou canceladas fora desta lista."). Sem nada escondido, nada.
 */
export function ForaDaLista({
  n,
  um,
  varios,
  href,
  acao = "Mostrar todos",
  botao,
}: {
  n: number;
  um: string;
  varios: string;
  href?: string;
  acao?: string;
  /**
   * Quando o "Ver" não é um endereço — abre um painel com a lista de quem
   * ficou de fora (os ex-clientes de /honorarios, 26/11/2026, melhoria-813) —,
   * o botão vem pronto e entra no lugar do link.
   */
  botao?: ReactNode;
}) {
  if (n <= 0) return null;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 text-fs-2 text-fg-muted">
      <span aria-hidden>·</span>
      <span className="tabular-nums">{NUMERO.format(n)} {n === 1 ? um : varios}</span>
      {(botao || href) && <span aria-hidden>·</span>}
      {botao ?? (href && <Link href={href} className="font-medium text-brand hover:underline">{acao}</Link>)}
    </span>
  );
}

/**
 * "1 conta", "38 contas", "500+ solicitações" — a contagem da barra.
 * `limitado` é o aviso da consulta de que parou no teto: a lista tem mais do
 * que mostra.
 */
const NUMERO = new Intl.NumberFormat("pt-BR");

export function contarItens(n: number, um: string, varios: string, limitado = false): string {
  const numero = NUMERO.format(n);
  if (limitado) return `${numero}+ ${varios}`;
  return `${numero} ${n === 1 ? um : varios}`;
}
