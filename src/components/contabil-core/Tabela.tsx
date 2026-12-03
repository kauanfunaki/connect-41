import type { ReactNode } from "react";

// As peças da tabela do Contábil Core (02/12/2026, MEL-978). O casco (`TabelaPadrao`) mora em
// `shared/ListaResponsiva` desde o #796: a tabela rola de lado no celular, em vez de sumir como o
// `TabelaNoDesktop`, porque as listas daqui não têm o par de cartões. As células seguem com as classes
// de antes; o casco vence o tamanho, o respiro e o alinhamento.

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
