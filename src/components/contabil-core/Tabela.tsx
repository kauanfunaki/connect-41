import type { ReactNode } from "react";

// A tabela do Contábil Core no casco do Connect (02/12/2026, MEL-978): `.c41-tabela` (globals.css) dá o
// cabeçalho em caixa alta de 11px, o corpo em 13px, o respiro das pontas e tudo centralizado. Escrito à mão,
// e não com o `TabelaNoDesktop padrao`, porque aquele some abaixo de `md` (o par dele são os cartões do
// celular), e as listas daqui não têm cartão: no celular a tabela rola de lado, como antes.
//
// As células seguem com as classes de antes; o casco vence o tamanho, o respiro e o alinhamento (fica fora de
// @layer). A tabela precisa ser filha direta do casco.

export const CASCO_DA_TABELA = "c41-tabela overflow-x-auto bg-surface border border-border rounded-lg";

export function TabelaPadrao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${CASCO_DA_TABELA} ${className}`.trim()}>{children}</div>;
}

/** A lista vazia dentro do `CascoDaTabela`: a barra (busca, Filtros) continua à vista para tirar o filtro. */
export function SemLinhas({ children }: { children: ReactNode }) {
  return (
    <div className="c41-sem-linhas">
      <p className="text-ui text-fg-muted">{children}</p>
    </div>
  );
}

/** A linha do cabeçalho e a célula dele. O casco pinta o fundo e põe a caixa alta. */
export const CABECALHO = "border-b border-border";
export const TH = "py-2 pr-3 font-semibold";
export const LINHA = "border-b border-border last:border-0";
