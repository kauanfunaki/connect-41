import { Card } from "@/components/ui/Card";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { formatarReaisDeCentavos } from "@/lib/format";
import type { LinhaDoMes, OrcamentoDoMes, TotalDoMes } from "@/lib/dre/orcamento/doMes";

// No casco (TabelaPadrao), que já desenha o cabeçalho e rola de lado no celular.
const TH = `px-3 ${COLUNA_PELO_CONTEUDO}`;
const TD = `px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`;
const moeda = (c: number) => formatarReaisDeCentavos(c);

/**
 * O mês do orçamento no formato do Orçamento de caixa do Omie (06/12/2026,
 * MEL-1150, seção 4 A): por grupo da DRE, o previsto da versão, o a realizar
 * (títulos em aberto que vencem no mês), o realizado (pago ou recebido no
 * mês) e o saldo do previsto. Entradas e saídas separadas, com o total de
 * cada uma, como a grade do ano embaixo.
 */
export function TabelaDoMes({ titulo, acoes, dados }: { titulo: string; acoes?: React.ReactNode; dados: OrcamentoDoMes }) {
  const entradas = dados.linhas.filter((l) => l.origem === "recebimento");
  const saidas = dados.linhas.filter((l) => l.origem === "pagamento");
  const linha = (l: LinhaDoMes) => (
    <tr key={l.code} className="border-b border-border-soft">
      <td className="px-3 text-fg-secondary">{l.label}</td>
      <td className={TD}>{moeda(l.previsto)}</td>
      <td className={TD}>{moeda(l.aRealizar)}</td>
      <td className={TD}>{moeda(l.realizado)}</td>
      <td className={`${TD} ${l.saldo < 0 ? "text-danger-fg" : ""}`}>{moeda(l.saldo)}</td>
    </tr>
  );
  const total = (rotulo: string, t: TotalDoMes) => (
    <tr className="border-b border-border bg-surface-hover font-medium">
      <td className="px-3">{rotulo}</td>
      <td className={TD}>{moeda(t.previsto)}</td>
      <td className={TD}>{moeda(t.aRealizar)}</td>
      <td className={TD}>{moeda(t.realizado)}</td>
      <td className={`${TD} ${t.saldo < 0 ? "text-danger-fg" : ""}`}>{moeda(t.saldo)}</td>
    </tr>
  );

  return (
    <section className="mb-4 space-y-2" aria-label={titulo}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section font-semibold text-fg">{titulo}</h2>
        {acoes}
      </div>
      {dados.linhas.length === 0 ? (
        <Card className="p-4">
          <p className="text-ui text-fg-secondary">Nada previsto, a realizar ou realizado neste mês.</p>
        </Card>
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className="px-3">Grupo da DRE</th>
                <th className={TH}>Previsto</th>
                <th className={TH}>A realizar</th>
                <th className={TH}>Realizado</th>
                <th className={TH}>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {entradas.map(linha)}
              {entradas.length > 0 && total("Total de entradas", dados.entradas)}
              {saidas.map(linha)}
              {saidas.length > 0 && total("Total de saídas", dados.saidas)}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </section>
  );
}
