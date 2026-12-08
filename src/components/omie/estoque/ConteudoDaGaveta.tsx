import { Suspense } from "react";
import { produtoEmDia, valorEmEstoque, type LocalDoEstoque, type ProdutoNaPosicao } from "@/lib/integracoes/omie/estoque";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { EsqueletoDoExtrato, UltimosMovimentos } from "./Extrato";
import { SelosDaSituacao } from "./SelosDaSituacao";
import { qtd, reais } from "./formato";

/** O título de cada bloco da gaveta, em caixa alta como o rótulo do painel do FilterButton. */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-micro font-semibold uppercase tracking-wide text-fg-muted">{children}</h3>;
}

/**
 * O que a gaveta do produto mostra (06/12/2026, MEL-1145), como a aba Estoque
 * do cadastro de produto no Omie: os números da última leitura, o saldo de
 * cada local e os últimos movimentos, lidos na hora no Omie (30 dias). O
 * "Ver o extrato completo" leva à aba Movimentos com o produto escolhido.
 */
export function ConteudoDaGaveta({
  produto,
  locais,
  consulta,
  hrefDoExtrato,
}: {
  produto: ProdutoNaPosicao;
  locais: LocalDoEstoque[];
  consulta: { tenantId: string; companyId: string; produtoId: string; de: string; ate: string; local: string | null };
  hrefDoExtrato: string;
}) {
  const nomeDoLocal = (id: string) => locais.find((l) => l.id === id)?.descricao ?? (id === "0" ? "Sem local" : `Local ${id}`);
  const padrao = (id: string) => locais.find((l) => l.id === id)?.padrao ?? false;
  const numeros: [string, string][] = [
    ["Saldo", qtd(produto.saldo)],
    ["Reservado", qtd(produto.reservado)],
    ["Físico", qtd(produto.fisico)],
    ["Em pedido de venda", qtd(produto.pendente)],
    ["Mínimo", produto.estoqueMinimo ? qtd(produto.estoqueMinimo) : "—"],
    ["CMC", reais(produto.cmc)],
    ["Valor em estoque", reais(valorEmEstoque(produto))],
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-helper text-fg-muted">
          {produto.codigo}
          {produto.unidade ? <> · {produto.unidade}</> : null}
          {produto.familia ? <> · {produto.familia}</> : null}
        </p>
        {!produtoEmDia(produto) && (
          <p className="mt-2">
            <SelosDaSituacao p={produto} />
          </p>
        )}
      </div>

      <section>
        <Rotulo>Na última leitura</Rotulo>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-ui">
          {numeros.map(([rotulo, valor]) => (
            <div key={rotulo} className="flex items-baseline justify-between gap-2 border-b border-border-soft pb-1">
              <dt className="text-fg-secondary">{rotulo}</dt>
              <dd className="tabular-nums font-semibold">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <Rotulo>Por local</Rotulo>
        <ul className="divide-y divide-border-soft">
          {produto.porLocal.map((l) => (
            <li key={l.local} className="flex items-center justify-between gap-3 py-2 text-ui">
              <span className="flex min-w-0 items-center gap-2">
                <span className="break-words">{nomeDoLocal(l.local)}</span>
                {padrao(l.local) && <Selo tom="marca">Padrão</Selo>}
              </span>
              <span className="shrink-0 tabular-nums font-semibold">{qtd(l.saldo)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <Rotulo>Últimos movimentos</Rotulo>
        <Suspense fallback={<EsqueletoDoExtrato linhas={4} />}>
          <UltimosMovimentos consulta={consulta} />
        </Suspense>
        <div className="mt-3">
          <Button href={hrefDoExtrato} variant="link">
            Ver o extrato completo
          </Button>
        </div>
      </section>
    </div>
  );
}
