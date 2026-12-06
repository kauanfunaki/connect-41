import { AlertTriangle, Boxes, Coins, Package } from "lucide-react";
import {
  abaixoDoMinimo,
  filtrarEstoque,
  juntarPorProduto,
  linhasDoLocal,
  paginar,
  recortarPosicao,
  totaisDaPosicao,
  valorEmEstoque,
  type ProdutoNaPosicao,
  type RecorteDaPosicao,
} from "@/lib/integracoes/omie/estoque";
import type { EspelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import Link from "next/link";
import { ENDERECO_DO_ESTOQUE, hrefDoEstoque, qtd, reais, type ParametrosDoEstoque } from "./formato";

const POR_PAGINA = 50;

/** A linha inteira abre a gaveta: o link está no nome, com o `::after` cobrindo a linha (DESIGN-SYSTEM-TABELAS). */
const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

function SeloDoMinimo({ p }: { p: ProdutoNaPosicao }) {
  return abaixoDoMinimo(p) ? <Selo tom="atencao">Abaixo do mínimo</Selo> : null;
}

/**
 * A aba Posição do Estoque do cliente (06/12/2026, MEL-1145), como o relatório
 * Posição de estoque do Omie: os totais valorizados, o local e o recorte (com
 * saldo, abaixo do mínimo) no Filtros, e a tabela que abre a gaveta do
 * produto. Com um local escolhido, os números são os daquele local; sem, a
 * soma de todos.
 */
export function AbaDaPosicao({
  espelho,
  params,
  busca,
  pedida,
  local,
  recorte,
}: {
  espelho: EspelhoDaEmpresa;
  params: ParametrosDoEstoque;
  busca: string;
  pedida: number;
  local: string | null;
  recorte: RecorteDaPosicao;
}) {
  const produtos = juntarPorProduto(linhasDoLocal(espelho.linhas, local));
  const totais = totaisDaPosicao(produtos);
  const achados = recortarPosicao(filtrarEstoque(produtos, busca), recorte);
  const pagina = paginar(achados, pedida, POR_PAGINA);
  const locaisDaLista = espelho.locais.filter((l) => !l.inativo || espelho.linhas.some((x) => x.local === l.id));
  const hrefDoProduto = (id: string) => hrefDoEstoque(params, { produto: id });

  return (
    <>
      <FaixaDeTotais
        itens={[
          { rotulo: "Produtos", valor: qtd(totais.produtos), icone: <Boxes aria-hidden /> },
          {
            rotulo: "Abaixo do mínimo",
            valor: qtd(totais.abaixoDoMinimo),
            tom: totais.abaixoDoMinimo > 0 ? "text-warning-fg" : undefined,
            icone: <AlertTriangle aria-hidden />,
            href: totais.abaixoDoMinimo > 0 ? hrefDoEstoque(params, { recorte: "abaixo-do-minimo", pagina: null, produto: null }) : undefined,
          },
          { rotulo: "Valor em estoque", valor: reais(totais.valor), detalhe: "saldo × CMC", icone: <Coins aria-hidden /> },
        ]}
      />

      <CascoDaTabela
        contagem={contarItens(achados.length, "produto", "produtos")}
        busca={
          <FormularioDeFiltro action={ENDERECO_DO_ESTOQUE} className="max-w-full">
            {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
            {local && <input type="hidden" name="local" value={local} />}
            {recorte && <input type="hidden" name="recorte" value={recorte} />}
            <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Código ou descrição…" aria-label="Buscar no estoque do cliente" className="w-72 max-w-full" />
          </FormularioDeFiltro>
        }
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              { chave: "local", rotulo: "Local", vazioLabel: "Todos os locais", opcoes: locaisDaLista.map((l) => ({ value: l.id, label: l.descricao })) },
              {
                chave: "recorte",
                rotulo: "Recorte",
                vazioLabel: "Todos",
                opcoes: [
                  { value: "com-saldo", label: "Com saldo" },
                  { value: "abaixo-do-minimo", label: "Abaixo do mínimo" },
                ],
              },
            ]}
          />
        }
      >
        {achados.length === 0 ? (
          <EmptyState
            icon={<Package />}
            title={produtos.length === 0 ? "Nenhum produto com estoque no Omie" : "Nada encontrado"}
            description={
              produtos.length === 0
                ? local
                  ? "Este local não tinha produto com estoque na última leitura."
                  : "O Omie respondeu que não existem registros de estoque nesta empresa na data da leitura."
                : "Nenhum produto com esse código, descrição ou recorte. Confira a busca ou limpe os filtros."
            }
          />
        ) : (
          <>
            <CartoesNoCelular>
              {pagina.itens.map((p) => (
                <Cartao key={p.id} className="relative">
                  <TopoDoCartao
                    nome={
                      <Link href={hrefDoProduto(p.id)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir ${p.descricao || p.codigo}`}>
                        {p.descricao || p.codigo}
                      </Link>
                    }
                    valor={<span className="tabular-nums">{qtd(p.saldo)}</span>}
                  />
                  <InfoDoCartao>
                    {p.codigo}
                    {p.unidade ? <> · {p.unidade}</> : null}
                    {p.familia ? <> · {p.familia}</> : null}
                  </InfoDoCartao>
                  <InfoDoCartao className="tabular-nums">
                    mínimo {p.estoqueMinimo ? qtd(p.estoqueMinimo) : "—"} · CMC {reais(p.cmc)} · valor {reais(valorEmEstoque(p))}
                  </InfoDoCartao>
                  {abaixoDoMinimo(p) && (
                    <PeDoCartao>
                      <SeloDoMinimo p={p} />
                    </PeDoCartao>
                  )}
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-205">
                <thead>
                  <tr>
                    <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                    <th>Produto</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Unidade</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Mínimo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>CMC</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.itens.map((p) => (
                    <tr key={p.id} className="relative">
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{p.codigo || "—"}</td>
                      <td>
                        <TextoDaCelula largura="max-w-80">
                          <Link href={hrefDoProduto(p.id)} scroll={false} className={LINK_DA_LINHA} aria-label={`Abrir ${p.descricao || p.codigo}`}>
                            {p.descricao || "—"}
                          </Link>
                        </TextoDaCelula>
                        {(p.familia || abaixoDoMinimo(p)) && (
                          <span className="flex flex-wrap items-center justify-center gap-1.5 mt-1 text-helper text-fg-muted">
                            {p.familia}
                            <SeloDoMinimo p={p} />
                          </span>
                        )}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{p.unidade ?? "—"}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold`}>{qtd(p.saldo)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{p.estoqueMinimo ? qtd(p.estoqueMinimo) : "—"}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{reais(p.cmc)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{reais(valorEmEstoque(p))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
            <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(n) => hrefDoEstoque(params, { pagina: String(n) })} total={achados.length} rotulo="produtos" />
          </>
        )}
      </CascoDaTabela>
    </>
  );
}
