import { ClipboardList } from "lucide-react";
import { paginar } from "@/lib/integracoes/omie/estoque";
import { buscarOrdens, contagemDasOrdens, recortarOrdens, type OrdemNaTela, type RecorteDasOrdens } from "@/lib/integracoes/omie/producao";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { SelosDaOrdem } from "./SelosDaOrdem";
import { dataBr, ENDERECO_DA_PRODUCAO, hrefDaProducao, qtd, type ParametrosDaProducao } from "./formato";

const POR_PAGINA = 50;

const comUnidade = (n: number | null, unidade: string | null) => (unidade && n !== null ? `${qtd(n)} ${unidade}` : qtd(n));

/**
 * A aba Ordens da Produção (08/12/2026, FUN-1227), como o quadro de ordens de
 * produção do Omie, em tabela: as abertas, as em produção e as concluídas dos
 * últimos 90 dias, nessa ordem, e a previsão mais perto primeiro. A etapa e o
 * prazo (atrasadas, sem estrutura) são campos do painel de Filtros, com a
 * contagem de cada opção; os cartões do resumo levam ao mesmo filtro.
 */
export function AbaDasOrdens({
  ordens,
  params,
  busca,
  pedida,
  recorte,
}: {
  ordens: OrdemNaTela[];
  params: ParametrosDaProducao;
  busca: string;
  pedida: number;
  recorte: RecorteDasOrdens;
}) {
  const achadas = recortarOrdens(buscarOrdens(ordens, busca), recorte);
  const pagina = paginar(achadas, pedida, POR_PAGINA);
  const quantos = contagemDasOrdens(ordens);

  return (
    <CascoDaTabela
      contagem={contarItens(achadas.length, "ordem", "ordens")}
      busca={
        <FormularioDeFiltro action={ENDERECO_DA_PRODUCAO} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          {recorte.etapa && <input type="hidden" name="etapa" value={recorte.etapa} />}
          {recorte.prazo && <input type="hidden" name="prazo" value={recorte.prazo} />}
          <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Número da ordem ou produto…" aria-label="Buscar nas ordens de produção" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
      filtros={
        <FiltrosDaTela
          naBarra
          campos={[
            {
              chave: "etapa",
              rotulo: "Etapa",
              vazioLabel: "Todas",
              opcoes: [
                { value: "aberta", label: "Aberta", n: quantos.aberta },
                { value: "em-producao", label: "Em produção", n: quantos["em-producao"] },
                { value: "concluida", label: "Concluída", n: quantos.concluida },
              ],
            },
            {
              chave: "prazo",
              rotulo: "Situação",
              vazioLabel: "Todas",
              opcoes: [
                { value: "atrasada", label: "Atrasadas", n: quantos.atrasada },
                { value: "sem-estrutura", label: "Sem estrutura lida", n: quantos["sem-estrutura"] },
              ],
            },
          ]}
        />
      }
    >
      {achadas.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={ordens.length === 0 ? "Nenhuma ordem de produção no Omie" : "Nada encontrado"}
          description={
            ordens.length === 0
              ? "A última leitura não trouxe ordem em aberto nem concluída nos últimos 90 dias."
              : "Nenhuma ordem com esse número, produto ou filtro. Confira a busca ou limpe os filtros."
          }
        />
      ) : (
        <>
          <CartoesNoCelular>
            {pagina.itens.map((o) => (
              <Cartao key={o.id}>
                <TopoDoCartao nome={o.produto.descricao} valor={<span className="tabular-nums">{comUnidade(o.quantidade, o.produto.unidade)}</span>} />
                <InfoDoCartao>
                  Ordem {o.numero}
                  {o.produto.codigo ? <> · {o.produto.codigo}</> : null}
                </InfoDoCartao>
                <InfoDoCartao className="tabular-nums">
                  previsão {dataBr(o.previsao)}
                  {o.etapa === "concluida" ? <> · concluída {dataBr(o.concluidaEm)}</> : o.inicio ? <> · início {dataBr(o.inicio)}</> : null}
                </InfoDoCartao>
                <PeDoCartao>
                  <SelosDaOrdem etapa={o.etapa} etapaDoOmie={o.etapaDoOmie} atrasada={o.atrasada} />
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-235">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Ordem</th>
                  <th>Produto</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Etapa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Quantidade</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Previsão</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Início</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Conclusão</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((o) => (
                  <tr key={o.id}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{o.numero}</td>
                    <td>
                      <TextoDaCelula largura="max-w-80">{o.produto.descricao}</TextoDaCelula>
                      {o.produto.codigo && <span className="block mt-1 text-helper text-fg-muted">{o.produto.codigo}</span>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <SelosDaOrdem etapa={o.etapa} etapaDoOmie={o.etapaDoOmie} atrasada={o.atrasada} />
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold`}>{comUnidade(o.quantidade, o.produto.unidade)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums${o.atrasada ? " text-warning-fg font-medium" : " text-fg-secondary"}`}>{dataBr(o.previsao)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{dataBr(o.inicio)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{o.etapa === "concluida" ? dataBr(o.concluidaEm) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
          <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(n) => hrefDaProducao(params, { pagina: String(n) })} total={achadas.length} rotulo="ordens" />
        </>
      )}
    </CascoDaTabela>
  );
}
