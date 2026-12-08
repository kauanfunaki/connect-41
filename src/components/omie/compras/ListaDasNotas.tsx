import Link from "next/link";
import { Inbox } from "lucide-react";
import { paginar } from "@/lib/integracoes/omie/estoque";
import {
  ROTULO_DO_ALERTA,
  buscarNotas,
  contagemDasNotas,
  recortarNotas,
  rotuloDaEtapa,
  type NotaNaTela,
  type RecorteDasNotas,
} from "@/lib/integracoes/omie/recebimentos";
import { moeda } from "@/lib/financeiro/formato";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { SelosDaNota } from "./SelosDaNota";
import { dataBr, ENDERECO_DAS_NOTAS, hrefDasNotas, qtd, reaisDoOmie, type ParametrosDasNotas } from "./formato";

const POR_PAGINA = 50;

/** A linha inteira abre a gaveta: o link está no número, com o `::after` cobrindo a linha (DESIGN-SYSTEM-TABELAS). */
const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

const nomeDaNota = (n: Pick<NotaNaTela, "numero" | "serie">) => `${n.numero}${n.serie ? `/${n.serie}` : ""}`;

/** "3 itens · 1 sem produto". */
function itensEmTexto(n: NotaNaTela): string {
  const itens = n.itens.length === 0 ? "sem itens" : n.itens.length === 1 ? "1 item" : `${qtd(n.itens.length)} itens`;
  return n.situacao === "a-conferir" && n.semProduto > 0 ? `${itens} · ${qtd(n.semProduto)} sem produto` : itens;
}

/** Os pedidos de compra da nota: "PC 123" ou "PC 123, PC 124". */
const pedidosEmTexto = (n: NotaNaTela) => (n.pedidos.length === 0 ? "—" : n.pedidos.map((p) => p.numero).join(", "));

/**
 * A lista das Notas a receber (08/12/2026, módulo 5 do plano do BPO), como o
 * Recebimento de NF-e do Omie: a fila a conferir primeiro, da mais antiga para
 * a mais nova. A situação é aba no topo do painel de Filtros (A conferir, o
 * padrão; Concluídas; Devolvidas; Canceladas; Todas); a etapa e o alerta são
 * campos do painel, com a contagem. A linha abre a gaveta da nota.
 */
export function ListaDasNotas({
  notas,
  params,
  busca,
  pedida,
  recorte,
}: {
  notas: NotaNaTela[];
  params: ParametrosDasNotas;
  busca: string;
  pedida: number;
  recorte: RecorteDasNotas;
}) {
  const buscadas = buscarNotas(notas, busca);
  const achadas = recortarNotas(buscadas, recorte);
  const pagina = paginar(achadas, pedida, POR_PAGINA);
  const quantas = contagemDasNotas(buscadas, recorte.situacao);
  const total = achadas.reduce((s, n) => s + Math.round((n.valor ?? 0) * 100), 0);
  const hrefDaNota = (id: string) => hrefDasNotas(params, { nota: id });

  return (
    <CascoDaTabela
      contagem={contarItens(achadas.length, "nota", "notas")}
      total={achadas.length > 0 ? moeda(total) : undefined}
      busca={
        <FormularioDeFiltro action={ENDERECO_DAS_NOTAS} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          {params.situacao && <input type="hidden" name="situacao" value={params.situacao} />}
          {recorte.etapa && <input type="hidden" name="etapa" value={recorte.etapa} />}
          {recorte.alerta && <input type="hidden" name="alerta" value={recorte.alerta} />}
          <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Nota, fornecedor, produto ou pedido…" aria-label="Buscar nas notas a receber" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
      filtros={
        <FiltrosDaTela
          naBarra
          situacao={{
            chave: "situacao",
            abas: [
              { value: "", label: "A conferir", n: quantas.porSituacao["a-conferir"] },
              { value: "concluido", label: "Concluídas", n: quantas.porSituacao.concluido },
              { value: "devolvido", label: "Devolvidas", n: quantas.porSituacao.devolvido },
              { value: "cancelado", label: "Canceladas", n: quantas.porSituacao.cancelado },
              { value: "todas", label: "Todas", n: quantas.todas },
            ],
          }}
          campos={[
            {
              chave: "etapa",
              rotulo: "Etapa",
              vazioLabel: "Todas",
              opcoes: quantas.etapas.map(([etapa, n]) => ({ value: etapa, label: rotuloDaEtapa(etapa), n })),
            },
            {
              chave: "alerta",
              rotulo: "Atenção",
              vazioLabel: "Todas",
              opcoes: (["dobro", "sem-produto", "parada"] as const).map((a) => ({ value: a, label: ROTULO_DO_ALERTA[a] })),
            },
          ]}
        />
      }
    >
      {achadas.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title={notas.length === 0 ? "Nenhuma nota de entrada no Omie" : recorte.situacao === "a-conferir" && !busca && !recorte.etapa && !recorte.alerta ? "Nenhuma nota a conferir" : "Nada encontrado"}
          description={
            notas.length === 0
              ? "A última leitura não trouxe recebimento de NF-e desta empresa no Omie."
              : recorte.situacao === "a-conferir" && !busca && !recorte.etapa && !recorte.alerta
                ? "Toda nota de entrada que chegou ao Omie já foi conferida. As concluídas estão em Filtros › Concluídas."
                : "Nenhuma nota com essa busca ou filtro. Confira a busca ou limpe os filtros."
          }
        />
      ) : (
        <>
          <CartoesNoCelular>
            {pagina.itens.map((n) => (
              <Cartao key={n.id} className="relative">
                <TopoDoCartao
                  nome={
                    <Link href={hrefDaNota(n.id)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir a nota ${nomeDaNota(n)} de ${n.fornecedor}`}>
                      {n.fornecedor}
                    </Link>
                  }
                  valor={<span className="tabular-nums">{reaisDoOmie(n.valor)}</span>}
                />
                <InfoDoCartao className="tabular-nums">
                  Nota {nomeDaNota(n)} · emissão {dataBr(n.emissao)}
                </InfoDoCartao>
                <InfoDoCartao>
                  {itensEmTexto(n)}
                  {n.pedidos.length > 0 ? <> · pedido {pedidosEmTexto(n)}</> : null}
                </InfoDoCartao>
                <PeDoCartao>
                  <SelosDaNota situacao={n.situacao} etapa={n.etapa} aviso={n.aviso} />
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-235">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Nota</th>
                  <th>Fornecedor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Etapa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Itens</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pedido de compra</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((n) => (
                  <tr key={n.id} className="relative">
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums${n.parada ? " text-warning-fg font-medium" : " text-fg-secondary"}`}>{dataBr(n.emissao)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      <Link href={hrefDaNota(n.id)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir a nota ${nomeDaNota(n)} de ${n.fornecedor}`}>
                        {nomeDaNota(n)}
                      </Link>
                    </td>
                    <td>
                      <TextoDaCelula largura="max-w-80">{n.fornecedor}</TextoDaCelula>
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <SelosDaNota situacao={n.situacao} etapa={n.etapa} aviso={n.aviso} />
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums${n.situacao === "a-conferir" && n.semProduto > 0 ? " text-warning-fg" : " text-fg-secondary"}`}>{itensEmTexto(n)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{pedidosEmTexto(n)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold`}>{reaisDoOmie(n.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
          <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(p) => hrefDasNotas(params, { pagina: String(p) })} total={achadas.length} rotulo="notas" />
        </>
      )}
    </CascoDaTabela>
  );
}
