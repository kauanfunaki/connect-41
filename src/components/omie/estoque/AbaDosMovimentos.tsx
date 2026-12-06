import { Suspense } from "react";
import Link from "next/link";
import { Package } from "lucide-react";
import { filtrarEstoque, juntarPorProduto, paginar, PERIODOS_DO_EXTRATO, type ProdutoNaPosicao } from "@/lib/integracoes/omie/estoque";
import type { EspelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { EsqueletoDoExtrato, TabelaDoExtrato } from "./Extrato";
import { ENDERECO_DO_ESTOQUE, hrefDoEstoque, qtd, type ParametrosDoEstoque } from "./formato";

const POR_PAGINA = 25;
const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

/**
 * A aba Movimentos do Estoque do cliente (06/12/2026, MEL-1145), como a tela
 * "Consultar e Movimentar Estoque" do Omie, só para consultar: escolhe-se o
 * produto, o período e o local, e o extrato (Kardex) é lido na hora no Omie,
 * um produto por vez. Sem produto, a lista do espelho para escolher.
 */
export function AbaDosMovimentos({
  espelho,
  params,
  consulta,
  busca,
  pedida,
}: {
  espelho: EspelhoDaEmpresa;
  params: ParametrosDoEstoque;
  /** O produto escolhido e o período, prontos para o Omie; `null` sem produto. */
  consulta: { tenantId: string; companyId: string; produtoId: string; de: string; ate: string; local: string | null } | null;
  busca: string;
  pedida: number;
}) {
  const produtos = juntarPorProduto(espelho.linhas);
  if (consulta) {
    const produto = produtos.find((p) => p.id === consulta.produtoId);
    if (!produto) {
      return (
        <Aviso tom="atencao">
          Este produto não está na última leitura do estoque desta empresa.{" "}
          <Link href={hrefDoEstoque(params, { produto: null })} className="underline">
            Escolher outro produto
          </Link>
        </Aviso>
      );
    }
    return <ExtratoDoEscolhido produto={produto} espelho={espelho} params={params} consulta={consulta} />;
  }

  const achados = filtrarEstoque(produtos, busca);
  const pagina = paginar(achados, pedida, POR_PAGINA);
  const hrefDoProduto = (id: string) => hrefDoEstoque(params, { produto: id, q: null, pagina: null });

  return (
    <>
      <p className="mb-3 text-ui text-fg-secondary">Escolha o produto para ler o extrato dele no Omie. O extrato é lido na hora, um produto por vez.</p>
      <CascoDaTabela
        contagem={contarItens(achados.length, "produto", "produtos")}
        busca={
          <FormularioDeFiltro action={ENDERECO_DO_ESTOQUE} className="max-w-full">
            {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
            <input type="hidden" name="aba" value="movimentos" />
            <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Código ou descrição…" aria-label="Buscar o produto do extrato" className="w-72 max-w-full" />
          </FormularioDeFiltro>
        }
      >
        {achados.length === 0 ? (
          <EmptyState icon={<Package />} title="Nada encontrado" description="Nenhum produto com esse código ou descrição na última leitura. Confira a busca." />
        ) : (
          <>
            <CartoesNoCelular>
              {pagina.itens.map((p) => (
                <Cartao key={p.id} className="relative">
                  <TopoDoCartao
                    nome={
                      <Link href={hrefDoProduto(p.id)} className={LINK_DA_LINHA} aria-label={`Ver o extrato de ${p.descricao || p.codigo}`}>
                        {p.descricao || p.codigo}
                      </Link>
                    }
                    valor={<span className="tabular-nums">{qtd(p.saldo)}</span>}
                  />
                  <InfoDoCartao>{p.codigo}</InfoDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                    <th>Produto</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.itens.map((p) => (
                    <tr key={p.id} className="relative">
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{p.codigo || "—"}</td>
                      <td>
                        <TextoDaCelula largura="max-w-96">
                          <Link href={hrefDoProduto(p.id)} className={LINK_DA_LINHA} aria-label={`Ver o extrato de ${p.descricao || p.codigo}`}>
                            {p.descricao || "—"}
                          </Link>
                        </TextoDaCelula>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{qtd(p.saldo)}</td>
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

function ExtratoDoEscolhido({
  produto,
  espelho,
  params,
  consulta,
}: {
  produto: ProdutoNaPosicao;
  espelho: EspelhoDaEmpresa;
  params: ParametrosDoEstoque;
  consulta: { tenantId: string; companyId: string; produtoId: string; de: string; ate: string; local: string | null };
}) {
  const locais = espelho.locais.filter((l) => !l.inativo || espelho.linhas.some((x) => x.local === l.id));
  return (
    <>
      <Card className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-section font-semibold break-words">{produto.descricao || produto.codigo}</p>
            <p className="text-helper text-fg-muted">
              {produto.codigo}
              {produto.unidade ? <> · {produto.unidade}</> : null}
              {produto.familia ? <> · {produto.familia}</> : null} · saldo na última leitura {qtd(produto.saldo)}
            </p>
          </div>
          <Button href={hrefDoEstoque(params, { produto: null, periodo: null, local: null })} variant="secondary" size="sm">
            Trocar produto
          </Button>
        </div>
      </Card>
      <div className="mb-3">
        <FiltrosDaTela
          campos={[
            { chave: "periodo", rotulo: "Período", padrao: "30", opcoes: PERIODOS_DO_EXTRATO.map((p) => ({ value: p.value, label: p.label })) },
            { chave: "local", rotulo: "Local", vazioLabel: "Todos os locais", opcoes: locais.map((l) => ({ value: l.id, label: l.descricao })) },
          ]}
        />
      </div>
      {/* A chave é a consulta: trocar o período ou o local volta ao carregamento. */}
      <Suspense key={`${consulta.produtoId}|${consulta.de}|${consulta.ate}|${consulta.local ?? ""}`} fallback={<EsqueletoDoExtrato />}>
        <TabelaDoExtrato consulta={consulta} locais={espelho.locais} />
      </Suspense>
    </>
  );
}
