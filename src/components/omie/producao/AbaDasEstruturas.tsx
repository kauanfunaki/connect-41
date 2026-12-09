import Link from "next/link";
import { Layers } from "lucide-react";
import { paginar } from "@/lib/integracoes/omie/estoque";
import { filtrarEstruturas, type EstruturaDoProduto } from "@/lib/integracoes/omie/producao";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { ENDERECO_DA_PRODUCAO, hrefDaProducao, qtd, type ParametrosDaProducao } from "./formato";

const POR_PAGINA = 50;

/** A linha inteira abre a gaveta: o link está no nome, com o `::after` cobrindo a linha (DESIGN-SYSTEM-TABELAS). */
const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

/**
 * A aba Estruturas da Produção (08/12/2026, FUN-1227), como a aba Estrutura
 * do cadastro de produto no Omie: cada produto fabricado, com quantas
 * matérias-primas vão na receita e quantas ordens em aberto pedem ele. A
 * linha abre a gaveta com a receita (matéria-prima, quantidade, perda e o
 * saldo no estoque). A busca acha pelo produto e também pela matéria-prima.
 */
export function AbaDasEstruturas({
  estruturas,
  ordensEmAberto,
  params,
  busca,
  pedida,
}: {
  estruturas: EstruturaDoProduto[];
  /** Quantas ordens em aberto pedem cada produto. */
  ordensEmAberto: ReadonlyMap<string, number>;
  params: ParametrosDaProducao;
  busca: string;
  pedida: number;
}) {
  const achadas = filtrarEstruturas(estruturas, busca);
  const pagina = paginar(achadas, pedida, POR_PAGINA);
  const hrefDoProduto = (id: string) => hrefDaProducao(params, { produto: id });

  return (
    <CascoDaTabela
      contagem={contarItens(achadas.length, "produto com estrutura", "produtos com estrutura")}
      busca={
        <FormularioDeFiltro action={ENDERECO_DA_PRODUCAO} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          <input type="hidden" name="aba" value="estruturas" />
          <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Produto ou matéria-prima…" aria-label="Buscar nas estruturas" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
    >
      {achadas.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title={estruturas.length === 0 ? "Nenhuma estrutura de produto no Omie" : "Nada encontrado"}
          description={
            estruturas.length === 0
              ? "A última leitura não trouxe produto com estrutura cadastrada no Omie desta empresa."
              : "Nenhum produto ou matéria-prima com esse código ou descrição. Confira a busca."
          }
        />
      ) : (
        <>
          <CartoesNoCelular>
            {pagina.itens.map((e) => (
              <Cartao key={e.produtoId} className="relative">
                <TopoDoCartao
                  nome={
                    <Link href={hrefDoProduto(e.produtoId)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir a estrutura de ${e.descricao}`}>
                      {e.descricao}
                    </Link>
                  }
                  valor={<span className="tabular-nums">{qtd(e.itens.length)}</span>}
                />
                <InfoDoCartao>
                  {e.codigo}
                  {e.unidade ? <> · {e.unidade}</> : null}
                  {e.familia ? <> · {e.familia}</> : null}
                </InfoDoCartao>
                <InfoDoCartao>{(ordensEmAberto.get(e.produtoId) ?? 0) > 0 ? `${qtd(ordensEmAberto.get(e.produtoId) ?? 0)} em ordens em aberto` : "sem ordem em aberto"}</InfoDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-200">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th>Produto</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Unidade</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Matérias-primas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Ordens em aberto</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((e) => (
                  <tr key={e.produtoId} className="relative">
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{e.codigo || "—"}</td>
                    <td>
                      <TextoDaCelula largura="max-w-80">
                        <Link href={hrefDoProduto(e.produtoId)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir a estrutura de ${e.descricao}`}>
                          {e.descricao}
                        </Link>
                      </TextoDaCelula>
                      {e.familia && <span className="block mt-1 text-helper text-fg-muted">{e.familia}</span>}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{e.unidade ?? "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{qtd(e.itens.length)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{(ordensEmAberto.get(e.produtoId) ?? 0) > 0 ? qtd(ordensEmAberto.get(e.produtoId) ?? 0) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
          <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(n) => hrefDaProducao(params, { pagina: String(n) })} total={achadas.length} rotulo="produtos" />
        </>
      )}
    </CascoDaTabela>
  );
}
