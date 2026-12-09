import Link from "next/link";
import { Repeat } from "lucide-react";
import { paginar } from "@/lib/integracoes/omie/estoque";
import { contratosDoRecorte, ORDEM_DAS_SITUACOES, ROTULO_DA_SITUACAO, type ContratoNaTela, type FiltroDosContratos } from "@/lib/integracoes/omie/contratos";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { dataBr, ENDERECO_DOS_CONTRATOS, frequenciaEDia, hrefDosContratos, reais, SELO_DA_SITUACAO, type ParametrosDosContratos } from "./formato";

const POR_PAGINA = 50;

function Servicos({ c }: { c: ContratoNaTela }) {
  const primeiro = c.itens[0]?.descricao ?? "—";
  return (
    <>
      {primeiro}
      {c.itens.length > 1 && <span className="text-fg-muted"> +{c.itens.length - 1}</span>}
    </>
  );
}

function Proximo({ c }: { c: ContratoNaTela }) {
  if (!c.proximo) return <span className="text-fg-muted">—</span>;
  return (
    <span className={c.proximo.atrasado ? "font-medium text-warning-fg" : undefined} data-dica={c.proximo.atrasado ? "O dia do faturamento passou e o Omie ainda não faturou este mês" : undefined}>
      {dataBr(c.proximo.dataKey)}
    </span>
  );
}

/**
 * A lista dos Contratos de serviço (08/12/2026, FUN-1262), como a lista de
 * contratos do Omie: o que fatura primeiro em cima (ativos, depois em
 * preparação, suspensos e cancelados), o próximo faturamento mais perto
 * primeiro. A situação e o prazo são campos do painel de Filtros, com a
 * contagem; o nome do cliente abre o contrato na gaveta.
 */
export function ListaDosContratos({
  contratos,
  params,
  filtro,
  pedida,
  hojeKey,
}: {
  contratos: ContratoNaTela[];
  params: ParametrosDosContratos;
  filtro: FiltroDosContratos;
  pedida: number;
  hojeKey: string;
}) {
  const achados = contratosDoRecorte(contratos, filtro, hojeKey);
  const pagina = paginar(achados, pedida, POR_PAGINA);
  const porSituacao = (s: (typeof ORDEM_DAS_SITUACOES)[number]) => contratos.filter((c) => c.situacao === s).length;
  const semBusca = { ...filtro, busca: "" };
  const nDoPrazo = (prazo: FiltroDosContratos["prazo"]) => contratosDoRecorte(contratos, { ...semBusca, situacao: null, prazo }, hojeKey).length;
  const abrir = (c: ContratoNaTela) => hrefDosContratos(params, { contrato: c.id });

  return (
    <CascoDaTabela
      contagem={contarItens(achados.length, "contrato", "contratos")}
      busca={
        <FormularioDeFiltro action={ENDERECO_DOS_CONTRATOS} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          {filtro.situacao && <input type="hidden" name="situacao" value={filtro.situacao} />}
          {filtro.prazo && <input type="hidden" name="prazo" value={filtro.prazo} />}
          <CampoDeBusca compact name="q" defaultValue={filtro.busca} placeholder="Cliente, número ou serviço…" aria-label="Buscar nos contratos" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
      filtros={
        <FiltrosDaTela
          naBarra
          campos={[
            {
              chave: "situacao",
              rotulo: "Situação",
              vazioLabel: "Todas",
              opcoes: ORDEM_DAS_SITUACOES.filter((s) => s !== "outra" || porSituacao(s) > 0).map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s], n: porSituacao(s) })),
            },
            {
              chave: "prazo",
              rotulo: "Faturamento",
              vazioLabel: "Todos",
              opcoes: [
                { value: "a-faturar", label: "A faturar neste mês", n: nDoPrazo("a-faturar") },
                { value: "atrasados", label: "Dia do faturamento passado", n: nDoPrazo("atrasados") },
                { value: "vence-em-breve", label: "Vigência acaba em 60 dias", n: nDoPrazo("vence-em-breve") },
              ],
            },
          ]}
        />
      }
    >
      {achados.length === 0 ? (
        <EmptyState
          icon={<Repeat />}
          title={contratos.length === 0 ? "Nenhum contrato de serviço no Omie" : "Nada encontrado"}
          description={
            contratos.length === 0
              ? "A última leitura não trouxe contrato desta empresa. Contrato novo se cadastra em “Novo contrato no Omie”."
              : "Nenhum contrato com esse cliente, número, serviço ou filtro. Confira a busca ou limpe os filtros."
          }
        />
      ) : (
        <>
          <CartoesNoCelular>
            {pagina.itens.map((c) => (
              <Cartao key={c.id}>
                <TopoDoCartao
                  nome={
                    <Link href={abrir(c)} scroll={false} className="hover:underline">
                      {c.cliente}
                    </Link>
                  }
                  valor={<span className="tabular-nums">{reais(c.valorMensalCentavos)}</span>}
                />
                <InfoDoCartao>
                  {c.numero ? `Nº ${c.numero} · ` : ""}
                  <Servicos c={c} />
                </InfoDoCartao>
                <InfoDoCartao className="tabular-nums">
                  {frequenciaEDia(c.frequenciaRotulo, c.diaDoFaturamento)}
                  {c.proximo ? (
                    <>
                      {" "}
                      · próximo <Proximo c={c} />
                    </>
                  ) : null}
                </InfoDoCartao>
                <PeDoCartao>
                  <Selo tom={SELO_DA_SITUACAO[c.situacao]}>{ROTULO_DA_SITUACAO[c.situacao]}</Selo>
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-235">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th>Serviços</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Frequência</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Próximo faturamento</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={abrir(c)} scroll={false} className="font-medium text-fg hover:underline">
                        <TextoDaCelula largura="max-w-80">{c.cliente}</TextoDaCelula>
                      </Link>
                      {c.numero && <span className="block mt-1 text-helper text-fg-muted">Nº {c.numero}</span>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={SELO_DA_SITUACAO[c.situacao]}>{ROTULO_DA_SITUACAO[c.situacao]}</Selo>
                    </td>
                    <td>
                      <TextoDaCelula largura="max-w-72">
                        <Servicos c={c} />
                      </TextoDaCelula>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{frequenciaEDia(c.frequenciaRotulo, c.diaDoFaturamento)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      <Proximo c={c} />
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold`}>{reais(c.valorMensalCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
          <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(n) => hrefDosContratos(params, { pagina: String(n) })} total={achados.length} rotulo="contratos" />
        </>
      )}
    </CascoDaTabela>
  );
}
