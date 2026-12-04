import { Card } from "@/components/ui/Card";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { Contador } from "@/components/ui/Contador";

/**
 * Um bloco da tela do DP 2: título, o "?" com a explicação e o conteúdo.
 *
 * Menos texto (02/12/2026, melhoria-975): o `apoio` era um parágrafo de "como
 * funciona" embaixo de cada título — 50 deles nas telas do DP 2, alguns de
 * quatro linhas, empurrando a tabela para baixo. Agora vai para o "?" ao lado
 * do título (o mesmo da `dica` do CampoForm): o mouse, o foco pelo teclado e o
 * toque abrem, e o leitor de tela lê pelo `aria-label`. O que é dado ou estado
 * curto (o período das férias, "Vale hoje a de março") vai no `detalhe`, na
 * mesma linha do título — não vira dica escondida.
 */
export function Secao({
  titulo,
  contagem,
  apoio,
  detalhe,
  acao,
  children,
  className = "",
}: {
  titulo: string;
  /**
   * Quantos itens a lista do bloco tem: o `Contador` ao lado do título, como em
   * todo bloco dentro de cartão (04/12/2026, melhoria-975). O número não vai
   * mais no texto do título ("3 colaborador(es) de …").
   */
  contagem?: number;
  /** Como funciona — no "?" ao lado do título, nunca em parágrafo. */
  apoio?: string;
  /** Dado ou estado curto, na linha do título, em cinza. */
  detalhe?: React.ReactNode;
  acao?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card as="section" aria-label={titulo} className={`p-5 ${className}`.trim()}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="text-fs-5 font-semibold text-fg">{titulo}</h2>
          {contagem !== undefined && <Contador valor={contagem} teto={999} />}
          {apoio && <AjudaDoCampo texto={apoio} rotulo={titulo} />}
          {detalhe && <span className="text-fs-2 text-fg-muted">{detalhe}</span>}
        </div>
        {acao}
      </div>
      {children}
    </Card>
  );
}

/**
 * O subtítulo de um bloco dentro da seção (um formulário, um relatório), com o
 * "?" no lugar da frase de "como funciona" que vinha embaixo (02/12/2026,
 * melhoria-975). `className` para ocupar colunas na grade do formulário.
 */
export function SubtituloComDica({ titulo, dica, className = "" }: { titulo: string; dica: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`.trim()}>
      <h3 className="text-fs-3 font-semibold text-fg">{titulo}</h3>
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
