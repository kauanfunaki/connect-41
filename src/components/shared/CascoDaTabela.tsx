import type { ReactNode } from "react";
import Link from "next/link";
import { PainelDasColunas } from "@/components/shared/FiltroDeColunas";
import { ContagemDaLista, RecorteDasColunas } from "@/components/shared/recorteDasColunas";

/**
 * O casco da lista com a barra no topo (revisão de 05/10/2026, opção B
 * escolhida pelo Kauan). Desde 07/12/2026 (Notion 07/12, ponto 29, MEL-1206)
 * a barra é uma só em toda tabela: à esquerda a busca, o botão Filtros (com as
 * etiquetas do que está filtrado) e os botões da lista; à direita quantos
 * itens a lista tem — e o total, quando é dinheiro. Era o contrário (a
 * contagem à esquerda), com Chamados e a Auditoria já neste desenho.
 *
 * - No computador, barra e tabela são um cartão só: o casco desenha borda,
 *   fundo e sombra, e a tabela de dentro (`TabelaNoDesktop padrao` ou o div
 *   `.c41-tabela` escrito à mão) perde os dela (globals.css, `.c41-casco`).
 * - No celular a tabela vira cartões soltos (`CartoesNoCelular`), então a
 *   barra fica num cartão próprio em cima deles.
 * - A lista vazia entra no mesmo casco: a barra continua à vista, e é nela que
 *   se tira o filtro que esvaziou a lista.
 * - As colunas filtráveis da tabela de dentro (`FiltroDaColuna`) entram como
 *   campos do painel do Filtros da barra — o funil no cabeçalho saiu. Sem
 *   `filtros`, o casco põe um painel só com elas.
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
  /**
   * Um aviso ao lado da contagem (`ForaDaLista`: os ex-clientes fora da
   * auditoria). Os inativos escondidos por padrão não vêm mais aqui: são as
   * abas de situação do `FiltrosDaTela` (07/12/2026, MEL-1206).
   */
  fora?: ReactNode;
  busca?: ReactNode;
  /** O `FiltrosDaTela` com `naBarra` — o botão e as etiquetas. */
  filtros?: ReactNode;
  /** Ação da lista inteira (ex.: período, exportar), à direita dos filtros. */
  acoes?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Desde 07/12/2026 é o único desenho da barra: aceito e ignorado. */
  buscaAEsquerda?: boolean;
}) {
  // O recorte das colunas da tabela de dentro fica em volta das duas barras, a
  // do lote e a de sempre: marcar uma linha não perde o filtro.
  if (lote) return (
    <RecorteDasColunas>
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
    </RecorteDasColunas>
  );
  const ferramentas = (
    <div className="flex flex-wrap items-center gap-2 min-w-0 empty:hidden">
      {filtros}
      {/* O painel só com as colunas da tabela: some quando não há coluna
          filtrável ou quando o `filtros` já é um `FiltrosDaTela`. */}
      <PainelDasColunas />
      {acoes}
    </div>
  );
  const temResumo = Boolean(contagem || total || fora);
  return (
    <RecorteDasColunas>
      <div className={`c41-casco ${className}`.trim()}>
        <div className="c41-casco-barra flex flex-wrap items-center gap-x-4 gap-y-2 min-h-[52px] px-4 py-2.5 mb-2 bg-surface border border-border rounded-lg shadow-xs">
          {/* `p-0.5 -m-0.5`: a folga para o anel de foco do segmento não ser
              cortado pela rolagem lateral. */}
          {recortes && <div className="max-w-full overflow-x-auto p-0.5 -m-0.5">{recortes}</div>}
          {busca ? (
            <BuscaEFiltros busca={busca}>{ferramentas}</BuscaEFiltros>
          ) : (
            ferramentas
          )}
          {temResumo && (
            <p className="ml-auto flex flex-wrap items-baseline gap-x-2 min-w-0 text-ui">
              {contagem && (
                <span className="font-semibold text-fg">
                  <ContagemDaLista>{contagem}</ContagemDaLista>
                </span>
              )}
              {total && <span className="text-fg-muted tabular-nums">{total}</span>}
              {fora}
            </p>
          )}
        </div>
        {children}
      </div>
    </RecorteDasColunas>
  );
}

/**
 * A barra do casco sem a tabela pronta (17/12/2026, MEL-1418): para a lista cuja
 * barra não é "busca, Filtros e contagem" — a barra de endereço dos Arquivos.
 * Fica dentro de uma `<section className="c41-casco">`, com a tabela logo depois.
 */
export function BarraDoCasco({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`c41-casco-barra flex gap-x-4 gap-y-2 min-h-13 px-4 py-2.5 mb-2 bg-surface border border-border rounded-lg shadow-xs ${className}`.trim()}>{children}</div>
  );
}

/**
 * A busca e, logo depois dela, o Filtros (08/12/2026, MEL-1266, opção A
 * escolhida pelo Kauan). A largura da busca é a que a tela dá à `CampoDeBusca`
 * (256, 288, 320px…, pelo que dá para buscar ali), e o Filtros vem a 8px dela.
 * Antes a caixa da busca esticava até 448px (`flex-1 max-w-md`) com o campo
 * menor dentro, e o Filtros ficava solto, longe da busca. No celular a busca
 * ocupa a linha, com o Filtros ao lado (`.c41-busca-e-filtros` no globals.css).
 * Também na barra da tela Arquivos, que copia o desenho do casco.
 */
export function BuscaEFiltros({ busca, children }: { busca: ReactNode; children?: ReactNode }) {
  return (
    <div className="c41-busca-e-filtros flex flex-wrap items-center gap-2 min-w-0 max-w-full">
      <div className="c41-busca min-w-0 max-w-full">{busca}</div>
      {children}
    </div>
  );
}

/**
 * Um aviso ao lado da contagem: "· 9 ex-clientes fora · Ver" (25/11/2026,
 * melhoria-814). Sem nada de fora, nada. Até 07/12/2026 era também o
 * "· 12 inativas ocultas · Mostrar todas" das listas que escondem os inativos;
 * esse virou as abas "Ativas · Inativas · Todas" no topo do painel do Filtros
 * (`situacao` do `FiltrosDaTela`, Notion 07/12 ponto 29, MEL-1206).
 */
export function ForaDaLista({
  n,
  um,
  varios,
  href,
  acao = "Ver",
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
