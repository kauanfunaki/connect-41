import { ClipboardList, ReceiptText } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarReaisDeCentavos } from "@/lib/format";
import {
  ROTULO_DA_SITUACAO,
  ROTULO_DO_TIPO,
  cfopsPorExtenso,
  diaPorExtenso,
  rotuloDoMesDaPrevisao,
  type Faturamento,
  type ParcelaAFaturar,
  type ResumoDosPedidos,
  type SituacaoDoPedido,
} from "@/lib/relatorios/prontosDoBpo";

// As peças dos relatórios prontos dos modelos do BPO (08/12/2026, MEL-1150):
// o quadro do que falta faturar por etapa e mês, a lista das parcelas e a
// lista das notas do fechamento. Só desenham: a conta é de `prontosDoBpo.ts`.

const moeda = formatarReaisDeCentavos;
const traco = <span className="text-fg-muted">–</span>;
const valor = (centavos: number) => (centavos === 0 ? traco : moeda(centavos));

/** O selo da situação: o atraso pede atenção; o resto só informa. */
const TOM_DA_SITUACAO: Record<SituacaoDoPedido, "perigo" | "atencao" | "neutro"> = { atrasado: "perigo", hoje: "atencao", aguardando: "neutro" };

/**
 * O quadro etapa × mês da previsão de faturamento, com o total de cada etapa e
 * de cada mês — a aba de observações dos modelos ("Pedidos em produção ×
 * previsão de faturamento", "Total a faturar"). Grade de número: rola de lado.
 */
export function QuadroDosPedidos({ resumo }: { resumo: ResumoDosPedidos }) {
  return (
    <section aria-labelledby="quadro-dos-pedidos" className="mb-5">
      <h2 id="quadro-dos-pedidos" className="mb-2 text-section font-semibold text-fg">
        Por etapa e mês da previsão
      </h2>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Etapa</th>
              <th className={COLUNA_PELO_CONTEUDO}>Pedidos</th>
              {resumo.meses.map((m) => (
                <th key={m ?? "sem"} className={COLUNA_PELO_CONTEUDO}>
                  {rotuloDoMesDaPrevisao(m)}
                </th>
              ))}
              <th className={COLUNA_PELO_CONTEUDO}>Total a faturar</th>
            </tr>
          </thead>
          <tbody>
            {resumo.porEtapa.map((e) => (
              <tr key={e.codigo} className="border-b border-border">
                <td>
                  <TextoDaCelula>{e.etapa}</TextoDaCelula>
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{e.pedidos}</td>
                {e.valores.map((v, i) => (
                  <td key={resumo.meses[i] ?? "sem"} className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                    {valor(v)}
                  </td>
                ))}
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{moeda(e.centavos)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total a faturar</td>
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{resumo.total.pedidos}</td>
              {resumo.totalPorMes.map((v, i) => (
                <td key={resumo.meses[i] ?? "sem"} className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                  {valor(v)}
                </td>
              ))}
              <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(resumo.total.centavos)}</td>
            </tr>
          </tfoot>
        </table>
      </TabelaPadrao>
    </section>
  );
}

/**
 * As parcelas a faturar, uma por linha, na ordem do relatório do Omie
 * (situação, etapa, cliente). `filtros` é a barra (o Filtros e a pílula da
 * previsão); `vazio` é a frase quando o recorte não tem nada.
 */
export function ListaDasParcelas({
  parcelas,
  total,
  filtros,
  vazio,
}: {
  parcelas: readonly ParcelaAFaturar[];
  total: number;
  filtros?: React.ReactNode;
  vazio: { titulo: string; descricao: string };
}) {
  return (
    <CascoDaTabela filtros={filtros} contagem={contarItens(parcelas.length, "parcela", "parcelas")} total={parcelas.length > 0 ? moeda(total) : undefined}>
      {parcelas.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title={vazio.titulo} description={vazio.descricao} />
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                <th className={COLUNA_PELO_CONTEUDO}>Etapa</th>
                <th>Cliente</th>
                <th className={COLUNA_PELO_CONTEUDO}>Pedido</th>
                <th className={COLUNA_PELO_CONTEUDO}>Inclusão</th>
                <th className={COLUNA_PELO_CONTEUDO}>Vencimento</th>
                <th className={COLUNA_PELO_CONTEUDO}>Previsão</th>
                <th className={COLUNA_PELO_CONTEUDO}>Valor da parcela</th>
              </tr>
            </thead>
            <tbody>
              {parcelas.map((p) => (
                <tr key={p.chave} className="border-b border-border">
                  <td className={COLUNA_PELO_CONTEUDO}>
                    <Selo tom={TOM_DA_SITUACAO[p.situacao]}>{ROTULO_DA_SITUACAO[p.situacao]}</Selo>
                  </td>
                  <td className={COLUNA_PELO_CONTEUDO}>{p.etapa}</td>
                  <td>
                    <TextoDaCelula>{p.cliente}</TextoDaCelula>
                  </td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                    {p.numero}
                    {p.parcela !== "1/1" && <span className="text-fg-muted"> · {p.parcela}</span>}
                  </td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(p.inclusao) || traco}</td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(p.vencimento) || traco}</td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaPorExtenso(p.previsao) || traco}</td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(p.centavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </CascoDaTabela>
  );
}

/**
 * As notas do fechamento, da mais antiga para a mais nova, como o modelo. A
 * nota de entrada (a devolução) leva o selo e o valor negativo, que é como ela
 * entra no total.
 */
export function ListaDoFaturamento({ faturamento, filtros }: { faturamento: Faturamento; filtros?: React.ReactNode }) {
  const { linhas } = faturamento;
  return (
    <CascoDaTabela filtros={filtros} contagem={contarItens(linhas.length, "nota", "notas")} total={linhas.length > 0 ? moeda(faturamento.total) : undefined}>
      {linhas.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title="Nenhuma nota autorizada neste período" description="As notas chegam ao acervo do Fiscal pela leitura do Omie e pelo SPED." />
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
                <th className={COLUNA_PELO_CONTEUDO}>Nota fiscal</th>
                <th>Cliente</th>
                <th className={COLUNA_PELO_CONTEUDO}>CFOP</th>
                <th className={COLUNA_PELO_CONTEUDO}>Total da nota</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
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
                  <td>
                    <TextoDaCelula>{l.cliente ?? "—"}</TextoDaCelula>
                  </td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{cfopsPorExtenso(l.cfops) || traco}</td>
                  <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO} ${l.centavosNoTotal < 0 ? "text-danger" : ""}`.trim()}>
                    {l.centavos === null ? traco : moeda(l.centavosNoTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </CascoDaTabela>
  );
}
