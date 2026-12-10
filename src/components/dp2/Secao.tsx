import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";

/**
 * Um bloco da tela do DP: título, o "?" com a explicação e o conteúdo.
 *
 * Desde 09/12/2026 (MEL-1280, escolha X19 da página de opções do DP) o bloco é
 * a `ListaComTitulo` do sistema: a faixa de título com o nome, o `Contador`,
 * o "?" e a ação à direita, e o conteúdo embaixo, com o respiro do cartão. Era
 * um cartão próprio do DP, com o título em tamanho fixo e sem a faixa — o DP
 * destoava das outras listas. A API ficou a mesma, então as ~180 seções do DP
 * mudaram de uma vez.
 *
 * Menos texto (02/12/2026, melhoria-975): o `apoio` vai para o "?" ao lado do
 * título, nunca em parágrafo. O que é dado ou estado curto (o período das
 * férias, "Vale hoje a de março") vai no `detalhe`, na mesma linha do título.
 * `semRespiro` tira o respiro do conteúdo, para a tabela encostar na moldura.
 */
export function Secao({
  titulo,
  contagem,
  apoio,
  detalhe,
  acao,
  semRespiro = false,
  children,
  className = "",
}: {
  titulo: string;
  /**
   * Quantos itens a lista do bloco tem: o `Contador` ao lado do título, como em
   * todo bloco dentro de cartão (04/12/2026, melhoria-975). O número não vai
   * no texto do título ("3 colaborador(es) de …").
   */
  contagem?: number;
  /** Como funciona — no "?" ao lado do título, nunca em parágrafo. */
  apoio?: string;
  /** Dado ou estado curto, na linha do título, em cinza. */
  detalhe?: React.ReactNode;
  acao?: React.ReactNode;
  semRespiro?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <ListaComTitulo titulo={titulo} contagem={contagem} dica={apoio} detalhe={detalhe} acao={acao} className={className}>
      <div className={semRespiro ? "" : "p-4"}>{children}</div>
    </ListaComTitulo>
  );
}

/**
 * O subtítulo de um bloco dentro da seção (um formulário, um relatório), com o
 * "?" no lugar da frase de "como funciona" (02/12/2026, melhoria-975). Desde
 * 09/12/2026 (MEL-1280, X19) é o rótulo de seção do sistema (`.c41-rotulo`, o
 * mesmo do `FormSection`), não mais um h3 em tamanho próprio.
 * `className` para ocupar colunas na grade do formulário.
 */
export function SubtituloComDica({ titulo, dica, className = "" }: { titulo: string; dica: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`.trim()}>
      <h3 className="c41-rotulo">{titulo}</h3>
      <AjudaDoCampo texto={dica} rotulo={titulo} />
    </div>
  );
}

/**
 * As tabelas do DP 2 no casco padrão (02/12/2026, melhoria-975): eram
 * cabeçalho de 12px à esquerda, sem caixa alta, e números à direita — fora do
 * `.c41-tabela` das outras listas. O casco (globals.css) dá o cabeçalho em
 * caixa alta de 11px com fundo, tudo centralizado e o respiro das pontas; aqui
 * fica só o espaço entre as colunas. Sem o `hidden md:block` do
 * `TabelaNoDesktop`: o DP 2 não tem cartões no celular, a tabela rola de lado.
 */
export const TABELA = "c41-tabela overflow-x-auto rounded-lg border border-border bg-surface";
export const TH = "px-3 whitespace-nowrap";
export const TH_NUM = TH;
export const TD = "px-3";
export const TD_NUM = `${TD} tabular-nums whitespace-nowrap`;
export const TR = "border-b border-border-soft";
