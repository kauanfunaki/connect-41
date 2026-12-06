import { History } from "lucide-react";
import { extratoDoProduto } from "@/lib/integracoes/omie/estoqueServidor";
import type { LocalDoEstoque } from "@/lib/integracoes/omie/estoque";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { SkeletonLine } from "@/components/shared/SkeletonParts";
import { dataBr, hora, qtd, qtdComSinal, reais } from "./formato";

// O extrato (Kardex) do produto, lido na hora no Omie (06/12/2026, MEL-1145):
// a tabela da aba Movimentos e a lista curta da gaveta. Os dois são
// componentes do servidor que esperam o Omie dentro de um `Suspense`.

type Consulta = { tenantId: string; companyId: string; produtoId: string; de: string; ate: string; local: string | null };

/** O carregamento do extrato: a frase e as linhas. */
export function EsqueletoDoExtrato({ linhas = 5 }: { linhas?: number }) {
  return (
    <div>
      <p role="status" aria-live="polite" className="mb-2 text-ui text-fg-secondary">
        Lendo o extrato no Omie…
      </p>
      <div aria-hidden className="space-y-3">
        {Array.from({ length: linhas }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <SkeletonLine w="w-16" />
            <div className="flex-1 min-w-0">
              <SkeletonLine w={i % 2 === 0 ? "w-48 max-w-full" : "w-36 max-w-full"} />
            </div>
            <SkeletonLine w="w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A tabela do extrato, na aba Movimentos: em ordem de data, com o saldo depois de cada movimento. */
export async function TabelaDoExtrato({ consulta, locais }: { consulta: Consulta; locais: LocalDoEstoque[] }) {
  const r = await extratoDoProduto(consulta.tenantId, consulta.companyId, consulta.produtoId, { de: consulta.de, ate: consulta.ate }, consulta.local);
  if (!r.ok) return <Aviso tom="atencao">{r.erro}</Aviso>;
  const { movimentos, cortado, lidoEm } = r.extrato;
  const nomeDoLocal = (id: string | null) => (id ? (locais.find((l) => l.id === id)?.descricao ?? id) : "—");
  const comLocal = !consulta.local && locais.length > 1;

  return (
    <>
      {cortado && (
        <Aviso tom="atencao" className="mb-4">
          O período tem mais movimentos do que uma consulta traz: a lista mostra os primeiros {qtd(movimentos.length)}. Escolha um período menor.
        </Aviso>
      )}
      <CascoDaTabela contagem={contarItens(movimentos.length, "movimento", "movimentos")}>
        {movimentos.length === 0 ? (
          <EmptyState icon={<History />} title="Nenhum movimento no período" description="O Omie não tem entrada nem saída deste produto no período escolhido." />
        ) : (
          <>
            <CartoesNoCelular>
              {movimentos.map((m) => (
                <Cartao key={m.id}>
                  <TopoDoCartao nome={m.origem} valor={<span className="tabular-nums">{qtdComSinal(m.quantidade)}</span>} />
                  <InfoDoCartao>
                    {dataBr(m.data)}
                    {m.documento ? <> · {m.documento}</> : null}
                    {comLocal ? <> · {nomeDoLocal(m.local)}</> : null}
                  </InfoDoCartao>
                  <InfoDoCartao className="tabular-nums">
                    saldo {qtd(m.saldo)} · CMC {reais(m.cmc)}
                    {m.cancelado ? " · cancelado" : ""}
                  </InfoDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                    <th>Movimento</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Documento</th>
                    {comLocal && <th className={COLUNA_PELO_CONTEUDO}>Local</th>}
                    <th className={COLUNA_PELO_CONTEUDO}>Quantidade</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>CMC</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentos.map((m) => (
                    <tr key={m.id}>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBr(m.data)}</td>
                      <td>
                        <TextoDaCelula>{m.origem}</TextoDaCelula>
                        {m.cancelado && (
                          <span className="block mt-1">
                            <Selo tom="neutro">Cancelado</Selo>
                          </span>
                        )}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{m.documento ?? "—"}</td>
                      {comLocal && <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{nomeDoLocal(m.local)}</td>}
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold`}>
                        {qtdComSinal(m.quantidade)}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{qtd(m.saldo)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{reais(m.cmc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
      <NotaDeFonte>
        Extrato de {dataBr(consulta.de)} a {dataBr(consulta.ate)}, lido no Omie às {hora(lidoEm)}. A quantidade vem com o sinal: entrada positiva, saída negativa. O extrato não
        fica guardado no Connect; é lido na hora, um produto por vez.
      </NotaDeFonte>
    </>
  );
}

/** Os últimos movimentos do produto, na gaveta: os mais recentes primeiro, até 8. */
export async function UltimosMovimentos({ consulta }: { consulta: Consulta }) {
  const r = await extratoDoProduto(consulta.tenantId, consulta.companyId, consulta.produtoId, { de: consulta.de, ate: consulta.ate }, consulta.local);
  if (!r.ok) return <Aviso tom="atencao">{r.erro}</Aviso>;
  const ultimos = [...r.extrato.movimentos].reverse().slice(0, 8);
  if (ultimos.length === 0) return <p className="text-ui text-fg-muted">Nenhum movimento nos últimos 30 dias.</p>;
  return (
    <ul className="divide-y divide-border-soft">
      {ultimos.map((m) => (
        <li key={m.id} className="flex items-baseline justify-between gap-3 py-2 text-ui">
          <span className="min-w-0">
            <span className="tabular-nums text-fg-secondary">{dataBr(m.data)}</span> · <span className="break-words">{m.origem}</span>
            {m.documento ? <span className="text-fg-muted"> · {m.documento}</span> : null}
            {m.cancelado ? <span className="text-fg-muted"> · cancelado</span> : null}
          </span>
          <span className={`shrink-0 tabular-nums font-semibold`}>{qtdComSinal(m.quantidade)}</span>
        </li>
      ))}
    </ul>
  );
}
