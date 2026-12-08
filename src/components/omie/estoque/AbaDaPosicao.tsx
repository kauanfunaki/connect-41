import { Package } from "lucide-react";
import {
  contagemDosRecortes,
  filtrarEstoque,
  juntarPorProduto,
  linhasDoLocal,
  paginar,
  produtoEmDia,
  recortarPosicao,
  saldoNegativo,
  valorEmEstoque,
  type RecorteDaPosicao,
} from "@/lib/integracoes/omie/estoque";
import type { EspelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import Link from "next/link";
import { SelosDaSituacao } from "./SelosDaSituacao";
import { ENDERECO_DO_ESTOQUE, hrefDoEstoque, qtd, reais, type ParametrosDoEstoque } from "./formato";

const POR_PAGINA = 50;

/** A linha inteira abre a gaveta: o link está no nome, com o `::after` cobrindo a linha (DESIGN-SYSTEM-TABELAS). */
const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

/**
 * A aba Posição do Estoque do cliente (06/12/2026, MEL-1145), como o relatório
 * Posição de estoque do Omie: o local e os recortes no Filtros, e a tabela que
 * abre a gaveta do produto. Com um local escolhido, os números são os daquele
 * local; sem, a soma de todos.
 *
 * Desde 08/12/2026 (BUG-1200, escolha E1 = A) os totais subiram para o resumo
 * acima das abas (`ResumoDoEstoque`), a tabela ganhou a coluna Situação
 * (Negativo, Abaixo do mínimo, Pedido maior que o saldo ou Ok) e o recorte
 * virou dois campos do painel: Situação e Saldo, com a contagem de cada opção.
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
  const achados = recortarPosicao(filtrarEstoque(produtos, busca), recorte);
  const pagina = paginar(achados, pedida, POR_PAGINA);
  const quantos = contagemDosRecortes(produtos);
  const locaisDaLista = espelho.locais.filter((l) => !l.inativo || espelho.linhas.some((x) => x.local === l.id));
  const hrefDoProduto = (id: string) => hrefDoEstoque(params, { produto: id });

  return (
    <CascoDaTabela
      contagem={contarItens(achados.length, "produto", "produtos")}
      busca={
        <FormularioDeFiltro action={ENDERECO_DO_ESTOQUE} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          {local && <input type="hidden" name="local" value={local} />}
          {recorte.situacao && <input type="hidden" name="situacao" value={recorte.situacao} />}
          {recorte.saldo && <input type="hidden" name="saldo" value={recorte.saldo} />}
          <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Código ou descrição…" aria-label="Buscar no estoque do cliente" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
      filtros={
        <FiltrosDaTela
          naBarra
          campos={[
            { chave: "local", rotulo: "Local", vazioLabel: "Todos os locais", opcoes: locaisDaLista.map((l) => ({ value: l.id, label: l.descricao })) },
            {
              chave: "situacao",
              rotulo: "Situação",
              vazioLabel: "Todas",
              // O `?recorte=` antigo sai junto, para não ficar valendo por baixo.
              tambemTira: ["recorte"],
              opcoes: [
                { value: "abaixo-do-minimo", label: "Abaixo do mínimo", n: quantos["abaixo-do-minimo"] },
                { value: "negativo", label: "Saldo negativo", n: quantos.negativo },
                { value: "pedido-maior", label: "Pedido maior que o saldo", n: quantos["pedido-maior"] },
                { value: "ok", label: "Ok", n: quantos.ok },
              ],
            },
            {
              chave: "saldo",
              rotulo: "Saldo",
              vazioLabel: "Todos",
              tambemTira: ["recorte"],
              opcoes: [
                { value: "com-saldo", label: "Com saldo", n: quantos["com-saldo"] },
                { value: "zerado", label: "Zerados", n: quantos.zerado },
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
              : "Nenhum produto com esse código, descrição ou filtro. Confira a busca ou limpe os filtros."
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
                  valor={<span className={`tabular-nums${saldoNegativo(p) ? " text-danger" : ""}`}>{qtd(p.saldo)}</span>}
                />
                <InfoDoCartao>
                  {p.codigo}
                  {p.unidade ? <> · {p.unidade}</> : null}
                  {p.familia ? <> · {p.familia}</> : null}
                </InfoDoCartao>
                <InfoDoCartao className="tabular-nums">
                  mínimo {p.estoqueMinimo ? qtd(p.estoqueMinimo) : "—"} · CMC {reais(p.cmc)} · valor {reais(valorEmEstoque(p))}
                </InfoDoCartao>
                {!produtoEmDia(p) && (
                  <PeDoCartao>
                    <SelosDaSituacao p={p} />
                  </PeDoCartao>
                )}
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-235">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th>Produto</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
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
                      {p.familia && <span className="block mt-1 text-helper text-fg-muted">{p.familia}</span>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <SelosDaSituacao p={p} comOk />
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{p.unidade ?? "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold${saldoNegativo(p) ? " text-danger" : ""}`}>{qtd(p.saldo)}</td>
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
  );
}
