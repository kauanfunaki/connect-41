import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";

type Comum = {
  page: number;
  /** A última página. Sem ela — contagem no teto, como no acervo fiscal —
   *  vale `temProxima`, e o texto não diz "de N". */
  totalPages?: number;
  temProxima?: boolean;
  /** Total de itens, quando a tela quer dizer "397 empresas". */
  total?: number;
  /** O total é um piso ("mais de 1.000"), não a conta exata. */
  totalAproximado?: boolean;
  /** Nome do item no plural ("empresas"), para acompanhar o total. */
  rotulo?: string;
  /**
   * Para um painel estreito (as duas colunas da revisão da conciliação):
   * texto de ajuda, botões `xs` e sem a margem de cima — o painel dá o espaço.
   */
  compacta?: boolean;
  /** O nome da navegação para o leitor de tela, quando há duas na mesma tela. */
  rotuloDaNavegacao?: string;
};

/**
 * Os dois modos (18/12/2026, MEL-1473, lote 3):
 * - **pelo endereço** (`buildHref`): a página mora na URL e cada botão é um
 *   link — a lista que o servidor pagina;
 * - **local** (`aoMudar`): a página é um estado da tela e cada botão chama o
 *   `aoMudar(pagina)` — a lista que já veio inteira e se pagina na memória.
 *   Era o "Anterior / Próxima" escrito à mão em cada tabela.
 */
type PeloEndereco = Comum & { buildHref: (page: number) => string; aoMudar?: never };
type Local = Comum & { aoMudar: (page: number) => void; buildHref?: never };
export type PropsDaPaginacao = PeloEndereco | Local;

const INTEIRO = new Intl.NumberFormat("pt-BR");

export function Pagination(props: PropsDaPaginacao) {
  const { page, totalPages, temProxima = false, total, totalAproximado = false, rotulo, compacta = false, rotuloDaNavegacao = "Paginação" } = props;
  const conhecida = totalPages !== undefined;
  const haProxima = conhecida ? page < totalPages : temProxima;
  if (conhecida ? totalPages <= 1 : page <= 1 && !haProxima) return null;

  const tamanho = compacta ? "xs" : "sm";
  const icone = compacta ? 12 : 14;
  const botao = (alvo: number, ativo: boolean, conteudo: ReactNode) => {
    if (!ativo) return <Button variant="secondary" size={tamanho} disabled>{conteudo}</Button>;
    if (props.buildHref) return <Button href={props.buildHref(alvo)} variant="secondary" size={tamanho}>{conteudo}</Button>;
    const { aoMudar } = props;
    return <Button type="button" variant="secondary" size={tamanho} onClick={() => aoMudar?.(alvo)}>{conteudo}</Button>;
  };

  return (
    <nav className={`flex flex-wrap items-center justify-between gap-3 ${compacta ? "" : "mt-4"}`.trim()} aria-label={rotuloDaNavegacao}>
      <span className={`${compacta ? "text-helper" : "text-ui"} text-fg-muted tabular-nums`}>
        Página <strong className="font-semibold text-fg">{page}</strong>
        {conhecida && ` de ${totalPages}`}
        {total !== undefined && ` · ${totalAproximado ? "mais de " : ""}${INTEIRO.format(total)} ${rotulo ?? "itens"}`}
      </span>
      <div className="flex gap-1.5">
        {botao(page - 1, page > 1, <><ChevronLeft size={icone} /> Anterior</>)}
        {botao(page + 1, haProxima, <>Próxima <ChevronRight size={icone} /></>)}
      </div>
    </nav>
  );
}
