import { ClipboardList } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarReaisDeCentavos, formatInstantDateTime } from "@/lib/format";
import { diaDaChave } from "@/lib/financeiro/paginaDeContas";
import { pedidosPorEtapa, type PedidoDaTela } from "@/lib/bpo/vendasECompras";

/**
 * Os pedidos em aberto de uma empresa, só para consulta (06/12/2026, MEL-1150):
 * um total por etapa no alto, como as colunas do Kanban de pedidos do Omie, e
 * a lista, da previsão mais próxima. Serve aos pedidos de venda e de compra.
 */
export function ListaDePedidos({
  pedidos,
  ordemDasEtapas,
  lidosEm,
  rotuloDaContraparte,
  semLeitura,
}: {
  pedidos: PedidoDaTela[];
  ordemDasEtapas: string[];
  lidosEm: Date | null;
  rotuloDaContraparte: string;
  /** O que dizer sem pedido guardado: a empresa nunca foi lida, ou a leitura não trouxe nenhum — daqui não se distingue. */
  semLeitura: string;
}) {
  if (pedidos.length === 0) {
    return (
      <Card>
        <EmptyState icon={<ClipboardList />} title="Nenhum pedido em aberto" description={lidosEm ? "A última leitura do Omie não trouxe pedido em aberto." : semLeitura} />
      </Card>
    );
  }
  const etapas = pedidosPorEtapa(pedidos, ordemDasEtapas);
  return (
    <>
      <FaixaDeTotais itens={etapas.slice(0, 4).map((e) => ({ rotulo: e.etapa, valor: `${e.n} · ${formatarReaisDeCentavos(e.centavos)}` }))} />
      <CascoDaTabela contagem={contarItens(pedidos.length, "pedido", "pedidos")}>
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Nº</th>
                <th className="px-3">{rotuloDaContraparte}</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Etapa</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Previsão</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id} className="border-b border-border">
                  <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{p.numero}</td>
                  <td className="px-3">
                    <TextoDaCelula>{p.contraparte}</TextoDaCelula>
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{p.etapa}</td>
                  <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{p.previsao ? diaDaChave(p.previsao) : "—"}</td>
                  <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{formatarReaisDeCentavos(p.centavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </CascoDaTabela>
      {lidosEm && <NotaDeFonte>Lidos do Omie em {formatInstantDateTime(lidosEm)}, com a leitura das contas (a cada 6 horas). Para mudar um pedido, use o Omie.</NotaDeFonte>}
    </>
  );
}
