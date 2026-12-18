import { Building2, CalendarClock, Download, Landmark, TrendingDown } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Button } from "@/components/ui/Button";
import { CampoMes } from "@/components/ui/CampoMes";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { BaixaDoBem, ExcluirBem, FormularioDoBem } from "@/components/contabil/onda2/Imobilizado";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import { acumuladaAte, competenciaValida, depreciacaoDoMes, lancamentosDoMes, MODULO_IMOBILIZADO, relatorioPorConta, rotuloDaCategoria } from "@/lib/contabil/imobilizado/regras";
import { bensDaEmpresa } from "@/lib/contabil/imobilizado/servidor";
import { baixarBem, excluirBem, salvarBem } from "./actions";

export const dynamic = "force-dynamic";

const dataBr = (dia: string) => dia.split("-").reverse().join("/");
const reaisNoCampo = (centavos: number) => formatarNumero(centavos / 100, 2);

/**
 * Imobilizado (18/12/2026, FUN-1469): os bens de uma empresa, a depreciação
 * linear do mês e o lançamento no leiaute da Domínio. Receita 4 (faixa de
 * totais) no topo e 1 (lista) nos bens e no relatório por conta.
 */
export default async function ImobilizadoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_IMOBILIZADO);
  const params = await searchParams;
  const empresas = await empresasDoSeletor(ctx.tenantId!);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  if (!empresa) {
    return (
      <PageContainer>
        <PageHeader title="Imobilizado" />
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Building2 />} />
        ) : (
          <>
            <FiltroDaEmpresa foco={foco} />
            <EscolhaAEmpresa escolha={escolha} porQue="Os bens e a depreciação são de uma empresa por vez." />
          </>
        )}
      </PageContainer>
    );
  }

  const atual = saoPauloParts(new Date()).dateKey.slice(0, 7);
  const mes = competenciaValida(params.mes) ?? atual;
  const [bens, podeAgir, podeGerir, podeExportar] = await Promise.all([
    bensDaEmpresa(ctx.tenantId!, empresa.id),
    podeNoModulo(ctx, MODULO_IMOBILIZADO, "agir"),
    podeNoModulo(ctx, MODULO_IMOBILIZADO, "gerir"),
    podeNoModulo(ctx, MODULO_IMOBILIZADO, "exportar"),
  ]);
  const relatorio = relatorioPorConta(bens, mes);
  const lancamentos = lancamentosDoMes(bens, mes, "");
  const [ano, mm] = mes.split("-");
  const baixar = (formato: "txt" | "xlsx") => `/api/imobilizado/lancamentos?empresa=${empresa.id}&mes=${mes}&formato=${formato}`;

  return (
    <PageContainer>
      <PageHeader title="Imobilizado" meta={empresa.nome} action={podeAgir ? <FormularioDoBem companyId={empresa.id} action={salvarBem.bind(null, null)} /> : undefined} />
      <FiltroDaEmpresa foco={foco}>
        <FormularioDeFiltro action="/imobilizado" className="flex items-center gap-2">
          <input type="hidden" name="empresa" value={empresa.id} />
          <CampoMes compact name="mes" defaultValue={mes} className="w-40" aria-label="Competência" />
          <Button type="submit" variant="secondary" size="sm">
            Aplicar
          </Button>
        </FormularioDeFiltro>
      </FiltroDaEmpresa>

      <FaixaDeTotais
        className="mb-4"
        itens={[
          { rotulo: `Depreciação de ${mm}/${ano}`, valor: formatarReaisDeCentavos(relatorio.total.doMesCentavos), icone: <TrendingDown />, detalhe: `${lancamentos.length} lançamento(s)` },
          { rotulo: "Valor dos bens", valor: formatarReaisDeCentavos(relatorio.total.valorCentavos), icone: <Building2 />, detalhe: `${relatorio.total.bens} bem(ns) no mês` },
          { rotulo: "Depreciação acumulada", valor: formatarReaisDeCentavos(relatorio.total.acumuladaCentavos), icone: <CalendarClock /> },
          { rotulo: "Valor residual", valor: formatarReaisDeCentavos(relatorio.total.residualCentavos), icone: <Landmark /> },
        ]}
      />

      <div className="flex flex-col gap-4">
        <ListaComTitulo
          titulo={`Lançamento de ${mm}/${ano}`}
          contagem={lancamentos.length}
          dica="Uma partida por bem: débito na conta de despesa e crédito na depreciação acumulada, no último dia do mês, no leiaute de importação da Domínio."
          acao={
            podeExportar && lancamentos.length > 0 ? (
              <>
                <Button href={baixar("txt")} variant="secondary" size="sm" nativo download>
                  <Download size={14} aria-hidden /> Domínio (.txt)
                </Button>
                <Button href={baixar("xlsx")} variant="secondary" size="sm" nativo download>
                  <Download size={14} aria-hidden /> Planilha (.xlsx)
                </Button>
              </>
            ) : undefined
          }
        >
          {lancamentos.length === 0 ? (
            <EmptyState icon={<TrendingDown />} title="Nada a depreciar neste mês" description="Os bens começam a depreciar no mês seguinte ao da aquisição." />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Histórico</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Débito</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Crédito</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {lancamentos.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <TextoDaCelula linhas={2}>{l.complemento}</TextoDaCelula>
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{l.debito}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{l.credito}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(l.centavos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>

        <ListaComTitulo titulo="Bens" contagem={bens.length}>
          {bens.length === 0 ? (
            <EmptyState icon={<Building2 />} title="Nenhum bem cadastrado" description={podeAgir ? "Clique em “Novo bem” para começar." : undefined} />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Bem</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Conta</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Aquisição</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Taxa</th>
                    <th className={COLUNA_PELO_CONTEUDO}>No mês</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Acumulada</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {bens.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <TextoDaCelula linhas={2}>{b.descricao}</TextoDaCelula>
                        <span className="block text-helper text-fg-muted">{rotuloDaCategoria(b.categoria)}</span>
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{b.contaBem}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{dataBr(b.dataAquisicao)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(b.valorCentavos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarNumero(b.taxaAnual, 2)}%</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(depreciacaoDoMes(b, mes))}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(acumuladaAte(b, mes))}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {b.dataBaixa ? <Selo tom="neutro">Baixado em {dataBr(b.dataBaixa)}</Selo> : acumuladaAte(b, mes) >= b.valorCentavos ? <Selo tom="sucesso">Depreciado</Selo> : <Selo tom="marca">Em uso</Selo>}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <div className="flex items-center justify-end gap-2">
                          {podeAgir && (
                            <>
                              <FormularioDoBem
                                companyId={empresa.id}
                                action={salvarBem.bind(null, b.id)}
                                bem={{ ...b, valor: reaisNoCampo(b.valorCentavos), taxaAnual: b.taxaAnual.toFixed(2).replace(".", ",") }}
                              />
                              <BaixaDoBem companyId={empresa.id} dataBaixa={b.dataBaixa} motivoBaixa={b.motivoBaixa} action={baixarBem.bind(null, b.id)} />
                            </>
                          )}
                          {podeGerir && <ExcluirBem descricao={b.descricao} action={excluirBem.bind(null, b.id, empresa.id)} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>

        <ListaComTitulo titulo={`Relatório por conta em ${mm}/${ano}`} contagem={relatorio.linhas.length} dica="Os bens que existem no mês, somados pela conta do bem.">
          {relatorio.linhas.length === 0 ? (
            <EmptyState icon={<Landmark />} title="Nenhum bem neste mês" />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Conta do bem</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Bens</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                    <th className={COLUNA_PELO_CONTEUDO}>No mês</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Acumulada</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Residual</th>
                  </tr>
                </thead>
                <tbody>
                  {[...relatorio.linhas, relatorio.total].map((l) => (
                    <tr key={l.contaBem} className={l === relatorio.total ? "font-semibold" : undefined}>
                      <td>{l.contaBem}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.bens}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(l.valorCentavos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(l.doMesCentavos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(l.acumuladaCentavos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(l.residualCentavos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>

        <Aviso tom="info">
          A depreciação é linear e começa no mês seguinte ao da aquisição. A taxa sugerida pela categoria segue a tabela da Receita e pode ser mudada em cada bem.
        </Aviso>
      </div>
    </PageContainer>
  );
}
