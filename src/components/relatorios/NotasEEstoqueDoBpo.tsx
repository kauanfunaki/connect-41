import Link from "next/link";
import { Boxes, ReceiptText, ShoppingCart } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Pagination } from "@/components/shared/Pagination";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarCompetencia, formatarReaisDeCentavos } from "@/lib/format";
import { ROTULO_DO_TIPO, cfopsPorExtenso, diaPorExtenso } from "@/lib/relatorios/prontosDoBpo";
import {
  ROTULO_DA_ORIGEM,
  ROTULO_DA_SITUACAO_DA_NOTA,
  clientesDoQuadro,
  documentoPorExtenso,
  type LinhaDaNotaEmitida,
  type ResumoDasNotasEmitidas,
} from "@/lib/relatorios/notasEmitidas";
import type { NotaDeCompra, ResumoDasNotasDeCompra } from "@/lib/relatorios/notasDeCompra";
import { ROTULO_DA_SITUACAO_DO_PRODUTO, type LinhaDoLocal, type ProdutoDoRelatorio } from "@/lib/relatorios/produtosEEstoque";
import { ROTULO_DA_SITUACAO_DO_RECEBIMENTO, type SituacaoDoRecebimento } from "@/lib/integracoes/omie/recebimentos";
import type { SituacaoDoProduto } from "@/lib/integracoes/omie/estoque";

// As peças dos relatórios prontos que chegaram com o retorno do BPO no CHA-21
// (09/12/2026, MEL-1291): Faturamento das notas emitidas, Notas de compra e
// Produtos e estoque. Só desenham: a conta é de `src/lib/relatorios`. O mesmo
// desenho dos outros prontos (`ProntosDoBpo.tsx`): o quadro em `TabelaPadrao`
// com o total no rodapé, e a lista no casco com o Filtros e a pílula de
// Período na barra.

const moeda = formatarReaisDeCentavos;
const traco = <span className="text-fg-muted">–</span>;
const valor = (centavos: number) => (centavos === 0 ? traco : moeda(centavos));
const NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const CMC = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** A página da lista: a pedida, presa entre a primeira e a última. */
function daPagina<T>(itens: readonly T[], pagina: number, porPagina: number) {
  const totalDePaginas = Math.max(1, Math.ceil(itens.length / porPagina));
  const atual = Math.min(Math.max(1, pagina), totalDePaginas);
  return { atual, totalDePaginas, itens: itens.slice((atual - 1) * porPagina, atual * porPagina) };
}

type Paginada = { pagina: number; porPagina: number; hrefDaPagina: (n: number) => string; filtros?: React.ReactNode; vazio: { titulo: string; descricao: string } };

// ─── Faturamento das notas emitidas ─────────────────────────────────────────

/**
 * O quadro cliente × mês da emissão (só as autorizadas), com o total de cada
 * cliente e de cada mês. Na tela, os `limite` maiores e a soma dos outros (a
 * exportação leva todos); o nome do cliente recorta a lista só para ele.
 */
export function QuadroDosClientes({ resumo, limite, hrefDoCliente }: { resumo: ResumoDasNotasEmitidas; limite: number; hrefDoCliente: (chave: string) => string }) {
  const { mostrados, outros } = clientesDoQuadro({ ...resumo, porCliente: resumo.porCliente.filter((c) => c.notas > 0) }, limite);
  return (
    <section aria-labelledby="quadro-dos-clientes" className="mb-5">
      <h2 id="quadro-dos-clientes" className="mb-2 text-section font-semibold text-fg">
        Por cliente e mês da emissão
      </h2>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Cliente</th>
              <th className={COLUNA_PELO_CONTEUDO}>Notas</th>
              {resumo.meses.map((m) => (
                <th key={m} className={COLUNA_PELO_CONTEUDO}>
                  {formatarCompetencia(m)}
                </th>
              ))}
              <th className={COLUNA_PELO_CONTEUDO}>Total</th>
            </tr>
          </thead>
          <tbody>
            {mostrados.map((c) => (
              <tr key={c.chave} className="border-b border-border">
                <td>
                  <TextoDaCelula>
                    <Link href={hrefDoCliente(c.chave)} scroll={false} className="hover:underline">
                      {c.cliente}
                    </Link>
                  </TextoDaCelula>
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{c.notas}</td>
                {c.valores.map((v, i) => (
                  <td key={resumo.meses[i]} className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                    {valor(v)}
                  </td>
                ))}
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{moeda(c.centavos)}</td>
              </tr>
            ))}
            {outros && (
              <tr className="border-b border-border">
                <td className="text-fg-secondary">
                  Outros {outros.clientes} {outros.clientes === 1 ? "cliente" : "clientes"}
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{outros.notas}</td>
                {outros.valores.map((v, i) => (
                  <td key={resumo.meses[i]} className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                    {valor(v)}
                  </td>
                ))}
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{moeda(outros.centavos)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total geral</td>
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{resumo.autorizadas.n}</td>
              {resumo.totalPorMes.map((v, i) => (
                <td key={resumo.meses[i]} className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                  {valor(v)}
                </td>
              ))}
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(resumo.autorizadas.centavos)}</td>
            </tr>
          </tfoot>
        </table>
      </TabelaPadrao>
    </section>
  );
}

/**
 * As notas, da mais antiga para a mais nova, com a situação em selo (a
 * cancelada apagada, com o valor riscado: fica fora do total) e a origem.
 */
export function ListaDasNotasEmitidas({ linhas, total, ...p }: Paginada & { linhas: readonly LinhaDaNotaEmitida[]; total: number }) {
  const pagina = daPagina(linhas, p.pagina, p.porPagina);
  return (
    <CascoDaTabela filtros={p.filtros} contagem={contarItens(linhas.length, "nota", "notas")} total={linhas.length > 0 ? moeda(total) : undefined}>
      {linhas.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title={p.vazio.titulo} description={p.vazio.descricao} />
      ) : (
        <>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Nota fiscal</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th>Cliente</th>
                  <th className={COLUNA_PELO_CONTEUDO}>CFOP</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Origem</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Total da nota</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((l) => {
                  const cancelada = l.situacao === "CANCELADA";
                  return (
                    <tr key={l.id} className="border-b border-border">
                      <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(l.emissao)}</td>
                      <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                        <span className="text-fg-muted">{ROTULO_DO_TIPO[l.tipo]}</span> {l.numero}
                        {l.serie ? `/${l.serie}` : ""}
                        {l.entrada && (
                          <Selo tom="neutro" className="ml-2">
                            Entrada
                          </Selo>
                        )}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <Selo tom={cancelada ? "perigo" : "sucesso"}>{ROTULO_DA_SITUACAO_DA_NOTA[l.situacao]}</Selo>
                      </td>
                      <td>
                        <TextoDaCelula>{l.clienteNome}</TextoDaCelula>
                        {l.clienteDocumento && <span className="block mt-1 text-helper text-fg-muted tabular-nums">{documentoPorExtenso(l.clienteDocumento)}</span>}
                      </td>
                      <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{cfopsPorExtenso(l.cfops) || traco}</td>
                      <td className={`text-fg-secondary ${COLUNA_PELO_CONTEUDO}`}>{ROTULO_DA_ORIGEM[l.origem]}</td>
                      <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO} ${cancelada ? "text-fg-muted line-through" : l.centavosNoTotal < 0 ? "text-danger" : ""}`.trim()}>
                        {l.centavos === null ? traco : moeda(cancelada ? Math.abs(l.centavos) : l.centavosNoTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
          <Pagination page={pagina.atual} totalPages={pagina.totalDePaginas} buildHref={p.hrefDaPagina} total={linhas.length} rotulo="notas" />
        </>
      )}
    </CascoDaTabela>
  );
}

// ─── Notas de compra ─────────────────────────────────────────────────────────

const TOM_DO_RECEBIMENTO: Record<SituacaoDoRecebimento, TomDoSelo> = { "a-conferir": "atencao", concluido: "sucesso", devolvido: "neutro", cancelado: "perigo" };

/** O total por fornecedor, do que mais vendeu para o que menos; os `limite` maiores e a soma dos outros. */
export function QuadroDosFornecedores({ resumo, limite, hrefDoFornecedor }: { resumo: ResumoDasNotasDeCompra; limite: number; hrefDoFornecedor: (chave: string) => string }) {
  const mostrados = resumo.porFornecedor.slice(0, limite);
  const resto = resumo.porFornecedor.slice(limite);
  return (
    <section aria-labelledby="quadro-dos-fornecedores" className="mb-5">
      <h2 id="quadro-dos-fornecedores" className="mb-2 text-section font-semibold text-fg">
        Por fornecedor
      </h2>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Fornecedor</th>
              <th className={COLUNA_PELO_CONTEUDO}>CNPJ/CPF</th>
              <th className={COLUNA_PELO_CONTEUDO}>Notas</th>
              <th className={COLUNA_PELO_CONTEUDO}>Última emissão</th>
              <th className={COLUNA_PELO_CONTEUDO}>Total</th>
            </tr>
          </thead>
          <tbody>
            {mostrados.map((f) => (
              <tr key={f.chave} className="border-b border-border">
                <td>
                  <TextoDaCelula>
                    <Link href={hrefDoFornecedor(f.chave)} scroll={false} className="hover:underline">
                      {f.fornecedor}
                    </Link>
                  </TextoDaCelula>
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{documentoPorExtenso(f.documento) || traco}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{f.notas}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(f.ultima)}</td>
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{moeda(f.centavos)}</td>
              </tr>
            ))}
            {resto.length > 0 && (
              <tr className="border-b border-border">
                <td className="text-fg-secondary">
                  Outros {resto.length} {resto.length === 1 ? "fornecedor" : "fornecedores"}
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>{traco}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{resto.reduce((s, f) => s + f.notas, 0)}</td>
                <td className={COLUNA_PELO_CONTEUDO}>{traco}</td>
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{moeda(resto.reduce((s, f) => s + f.centavos, 0))}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total geral</td>
              <td className={COLUNA_PELO_CONTEUDO} />
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{resumo.total.notas}</td>
              <td className={COLUNA_PELO_CONTEUDO} />
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(resumo.total.centavos)}</td>
            </tr>
          </tfoot>
        </table>
      </TabelaPadrao>
    </section>
  );
}

/** As notas de entrada, por data de emissão e fornecedor. */
export function ListaDasNotasDeCompra({ notas, total, ...p }: Paginada & { notas: readonly NotaDeCompra[]; total: number }) {
  const pagina = daPagina(notas, p.pagina, p.porPagina);
  return (
    <CascoDaTabela filtros={p.filtros} contagem={contarItens(notas.length, "nota", "notas")} total={notas.length > 0 ? moeda(total) : undefined}>
      {notas.length === 0 ? (
        <EmptyState icon={<ShoppingCart />} title={p.vazio.titulo} description={p.vazio.descricao} />
      ) : (
        <>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Nota</th>
                  <th>Fornecedor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Recebida em</th>
                  <th>Categoria da compra</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Itens</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor da nota</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((n) => (
                  <tr key={n.id} className="border-b border-border">
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(n.emissao)}</td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{n.nota}</td>
                    <td>
                      <TextoDaCelula>{n.fornecedor}</TextoDaCelula>
                      {n.documento && <span className="block mt-1 text-helper text-fg-muted tabular-nums">{documentoPorExtenso(n.documento)}</span>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={TOM_DO_RECEBIMENTO[n.situacao]}>{ROTULO_DA_SITUACAO_DO_RECEBIMENTO[n.situacao]}</Selo>
                    </td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(n.recebidaEm) || traco}</td>
                    <td>
                      <TextoDaCelula>{n.categoria}</TextoDaCelula>
                    </td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{n.itens}</td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(n.centavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
          <Pagination page={pagina.atual} totalPages={pagina.totalDePaginas} buildHref={p.hrefDaPagina} total={notas.length} rotulo="notas" />
        </>
      )}
    </CascoDaTabela>
  );
}

// ─── Produtos e estoque ─────────────────────────────────────────────────────

const TOM_DO_PRODUTO: Record<SituacaoDoProduto, TomDoSelo> = { negativo: "perigo", "abaixo-do-minimo": "atencao", ok: "neutro" };

/** O estoque por local: os produtos, os com saldo, os abaixo do mínimo e o valor; o nome recorta a lista só para o local. */
export function QuadroDosLocais({ locais, hrefDoLocal }: { locais: readonly LinhaDoLocal[]; hrefDoLocal: (id: string) => string }) {
  const total = locais.reduce((s, l) => s + l.valorCentavos, 0);
  return (
    <section aria-labelledby="quadro-dos-locais" className="mb-5">
      <h2 id="quadro-dos-locais" className="mb-2 text-section font-semibold text-fg">
        Por local
      </h2>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Local</th>
              <th className={COLUNA_PELO_CONTEUDO}>Produtos</th>
              <th className={COLUNA_PELO_CONTEUDO}>Com saldo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Abaixo do mínimo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Valor em estoque</th>
            </tr>
          </thead>
          <tbody>
            {locais.map((l) => (
              <tr key={l.id} className="border-b border-border">
                <td>
                  <TextoDaCelula>
                    <Link href={hrefDoLocal(l.id)} scroll={false} className="hover:underline">
                      {l.local}
                    </Link>
                  </TextoDaCelula>
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{l.produtos}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{l.comSaldo}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO} ${l.abaixoDoMinimo > 0 ? "text-warning-fg font-medium" : ""}`.trim()}>{l.abaixoDoMinimo || traco}</td>
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{valor(l.valorCentavos)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total</td>
              <td className={COLUNA_PELO_CONTEUDO} />
              <td className={COLUNA_PELO_CONTEUDO} />
              <td className={COLUNA_PELO_CONTEUDO} />
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(total)}</td>
            </tr>
          </tfoot>
        </table>
      </TabelaPadrao>
    </section>
  );
}

/** A posição por produto, na ordem da descrição, com a situação em selo só no que pede atenção. */
export function ListaDosProdutos({ produtos, total, ...p }: Paginada & { produtos: readonly ProdutoDoRelatorio[]; total: number }) {
  const pagina = daPagina(produtos, p.pagina, p.porPagina);
  const qtd = (n: number | null) => (n === null ? traco : NUMERO.format(n));
  return (
    <CascoDaTabela filtros={p.filtros} contagem={contarItens(produtos.length, "produto", "produtos")} total={produtos.length > 0 ? moeda(total) : undefined}>
      {produtos.length === 0 ? (
        <EmptyState icon={<Boxes />} title={p.vazio.titulo} description={p.vazio.descricao} />
      ) : (
        <>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Família</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Mínimo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Custo médio</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor em estoque</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((x) => (
                  <tr key={x.id} className="border-b border-border">
                    <td>
                      <TextoDaCelula>{x.descricao || x.codigo}</TextoDaCelula>
                      {x.codigo && <span className="block mt-1 text-helper text-fg-muted">{x.codigo}</span>}
                    </td>
                    <td>
                      <TextoDaCelula>{x.familia ?? "—"}</TextoDaCelula>
                    </td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO} ${x.situacao === "negativo" ? "text-danger" : ""}`.trim()}>
                      {qtd(x.saldo)}
                      {x.saldo !== null && x.unidade ? <span className="text-fg-muted"> {x.unidade}</span> : null}
                    </td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{x.estoqueMinimo ? qtd(x.estoqueMinimo) : traco}</td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{x.cmc === null ? traco : CMC.format(x.cmc)}</td>
                    <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{x.valorCentavos === null ? traco : moeda(x.valorCentavos)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {x.situacao === "ok" ? <span className="text-fg-muted">{ROTULO_DA_SITUACAO_DO_PRODUTO.ok}</span> : <Selo tom={TOM_DO_PRODUTO[x.situacao]}>{ROTULO_DA_SITUACAO_DO_PRODUTO[x.situacao]}</Selo>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
          <Pagination page={pagina.atual} totalPages={pagina.totalDePaginas} buildHref={p.hrefDaPagina} total={produtos.length} rotulo="produtos" />
        </>
      )}
    </CascoDaTabela>
  );
}
