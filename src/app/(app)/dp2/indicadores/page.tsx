import Link from "next/link";
import { ChartColumn, Download } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { MetricCard } from "@/components/ui/MetricCard";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Colunas } from "@/components/shared/Graficos";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { Secao, TD, TD_NUM, TH, TH_NUM, TR, TABELA } from "@/components/dp2/Secao";
import { abrirTelaDeEmpresaDoDp2, brl, nomeDaCompetencia } from "@/lib/dp2/tela";
import { hojeIso } from "@/lib/datas/calendario";
import { dadosDoRelatorioMontado, indicadoresDaEmpresa } from "@/lib/dp2/indicadoresServidor";
import { MESES_DO_PAINEL, resumoDoPeriodo } from "@/lib/dp2/indicadores";
import { colunaDaRubrica, COLUNAS, COLUNAS_SEM_VALORES, descreverFiltros, GRUPOS, lerPedido, montarRelatorio, parametrosDoPedido, pedidoSemValores, totaisDoRelatorio, type Formato, type Valor } from "@/lib/dp2/relatorioMontado";
import { Aviso } from "@/components/ui/Aviso";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";

/**
 * Indicadores e relatórios do DP 2 (01/12/2026, funcionalidade-865): o
 * Dashboard Gerencial e o Gerenciador de Relatórios da Domínio. Em cima, a
 * série dos últimos 12 meses fechados da empresa; embaixo, o relatório que o
 * DP monta escolhendo as colunas e os filtros. Fica no módulo do Painel do
 * DP 2 (quem vê o painel vê os indicadores), uma empresa por vez.
 */

const LINHAS_NA_TELA = 50;
const numero = (v: number, casas = 2) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas });
const percentual = (v: number) => `${numero(v)}%`;
const mesCurto = (competencia: string) => `${competencia.slice(5, 7)}/${competencia.slice(2, 4)}`;
const nomeDe = (competencia: string) => nomeDaCompetencia(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)));

function celula(v: Valor, formato: Formato): string {
  if (v === null || v === "") return "—";
  if (formato === "moeda") return brl(Number(v));
  if (formato === "numero") return numero(Number(v));
  if (formato === "data" && typeof v === "string") return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  return String(v);
}

type Parametros = Record<string, string | string[] | undefined>;

export default async function IndicadoresDoDp2({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const empresaPedida = Array.isArray(params.empresa) ? params.empresa[0] : params.empresa;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_painel", empresaPedida);
  const cabecalho = <PageHeader title="Indicadores e relatórios" subtitle={tela.empresa ? tela.empresa.nome : undefined} action={<Button href="/dp2" variant="secondary">Painel do DP</Button>} />;
  if (!tela.empresa) {
    return (
      <PageContainer>
        {cabecalho}
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} porQue="Os indicadores e o relatório são de uma empresa por vez." /> : <EmptyState icon={<ChartColumn />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }

  const empresaId = tela.empresa.id;
  // O salário restrito (a regra em src/lib/dp2/salarioRestrito.ts; 08/12/2026,
  // BUG-1273), como em Colaboradores e na Competência: restrito, os indicadores
  // (todos tirados dos valores da folha) não aparecem e o relatório perde as
  // colunas em dinheiro e as rubricas — na tela e na planilha.
  const restrito = await salarioRestrito(tela.ctx, "dp2_painel", tela.setores, empresaId);
  const pedido = restrito ? pedidoSemValores(lerPedido(params)) : lerPedido(params);
  const [meses, dados] = await Promise.all([restrito ? [] : indicadoresDaEmpresa(tela.tenantId, empresaId), dadosDoRelatorioMontado(tela.tenantId, empresaId, pedido, hojeIso())]);
  const colunasDaTela = restrito ? COLUNAS_SEM_VALORES : COLUNAS;
  const resumo = resumoDoPeriodo(meses);
  const pedidoUsado = { ...pedido, competencia: dados.competencia };
  const relatorio = montarRelatorio(dados.pessoas, pedidoUsado, new Map(dados.rubricas.map((r) => [r.codigo, r.nome])));
  const totais = totaisDoRelatorio(relatorio);
  const filtros = descreverFiltros(pedido, {
    competencia: dados.competencia ? nomeDe(dados.competencia) : null,
    centroDeCusto: dados.centrosDeCusto.find((c) => c.id === pedido.centroDeCusto)?.nome ?? null,
    funcao: dados.funcoes.find((f) => f.id === pedido.funcao)?.nome ?? null,
  });
  const linkDaPlanilha = `/api/dp2/relatorio-montado?${parametrosDoPedido(pedidoUsado, { empresa: empresaId }).toString()}`;
  const escolhida = new Set(pedido.colunas);
  // As rubricas pedidas que não saíram nesta competência continuam marcadas (a coluna fica vazia).
  const rubricasDaTela = [
    ...dados.rubricas,
    ...pedido.colunas.filter((c) => c.startsWith("r:") && !dados.rubricas.some((r) => colunaDaRubrica(r.codigo) === c)).map((c) => ({ codigo: c.slice(2), nome: "não saiu nesta competência", tipo: "" })),
  ];

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />

      <Secao
        titulo={`Indicadores dos últimos ${MESES_DO_PAINEL} meses fechados`}
        apoio="Os valores em dinheiro são os totais gravados no cálculo de cada competência mensal fechada, os mesmos da tela da competência. Custo total = proventos + encargos (com o FGTS) + provisões. Horas extras, faltas e atrasos saem das linhas do holerite; absenteísmo = horas de falta e atraso sobre as horas do contrato."
        acao={
          !restrito && meses.length > 0 ? (
            <Button href={`/api/dp2/indicadores?empresa=${empresaId}`} download variant="secondary">
              <Download className="size-4" aria-hidden />
              Baixar em Excel
            </Button>
          ) : undefined
        }
      >
        {restrito ? (
          <Aviso tom="neutro">
            <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
          </Aviso>
        ) : meses.length === 0 ? (
          <p className="text-fs-3 text-fg-muted">A empresa ainda não tem competência mensal fechada. Os indicadores aparecem conforme as folhas são fechadas em Competência do mês.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 mb-5">
              <MetricCard label={`Custo total (${resumo.meses} meses)`} value={brl(resumo.custoTotal)} />
              <MetricCard label="Encargos no período" value={brl(resumo.encargos)} />
              <MetricCard label="Pessoas no último mês" value={resumo.pessoasNoFim} sub={`média ${numero(resumo.mediaDePessoas, 1)}`} />
              <MetricCard label="Admissões · desligamentos" value={`${resumo.admissoes} · ${resumo.desligamentos}`} />
              <MetricCard label="Horas extras no período" value={`${numero(resumo.horasExtras)} h`} sub={brl(resumo.valorHorasExtras)} />
              <MetricCard
                label="Absenteísmo médio"
                value={percentual(resumo.absenteismoMedio)}
              />
            </div>
            {resumo.variacaoDoCusto !== null && (
              <p className="text-fs-2 text-fg-muted -mt-2 mb-5">
                O custo total {resumo.variacaoDoCusto >= 0 ? "subiu" : "caiu"} {percentual(Math.abs(resumo.variacaoDoCusto))} do primeiro ao último mês fechado.
              </p>
            )}
            <div className="grid gap-6 md:grid-cols-2 mb-5">
              <Colunas titulo="Custo total por mês" colunas={meses.map((m) => ({ chave: m.competencia, rotulo: mesCurto(m.competencia), valor: m.custoTotal, destaque: m === meses[meses.length - 1] }))} formatar={(v) => brl(v)} />
              <Colunas titulo="Pessoas na folha por mês" colunas={meses.map((m) => ({ chave: m.competencia, rotulo: mesCurto(m.competencia), valor: m.pessoas, dica: `${m.admissoes} admissão(ões), ${m.desligamentos} desligamento(s)`, destaque: m === meses[meses.length - 1] }))} />
            </div>
            <div className={TABELA}>
              <table className="w-full min-w-[1100px]">
                <thead>
                  <tr>
                    <th className={TH}>Competência</th>
                    <th className={TH_NUM}>Pessoas</th>
                    <th className={TH_NUM}>Admissões</th>
                    <th className={TH_NUM}>Desligamentos</th>
                    <th className={TH_NUM}>Proventos</th>
                    <th className={TH_NUM}>Encargos</th>
                    <th className={TH_NUM}>Provisões</th>
                    <th className={TH_NUM}>Custo total</th>
                    <th className={TH_NUM}>Por pessoa</th>
                    <th className={TH_NUM}>Horas extras</th>
                    <th className={TH_NUM}>Faltas</th>
                    <th className={TH_NUM}>Absenteísmo</th>
                  </tr>
                </thead>
                <tbody>
                  {meses.map((m) => (
                    <tr key={m.competencia} className={TR}>
                      <td className={TD}>
                        <Link href={`/dp2/competencia/${m.competenciaId}`} className="underline">
                          {nomeDe(m.competencia)}
                        </Link>
                      </td>
                      <td className={TD_NUM}>{m.pessoas}</td>
                      <td className={TD_NUM}>{m.admissoes}</td>
                      <td className={TD_NUM}>{m.desligamentos}</td>
                      <td className={TD_NUM}>{brl(m.proventos)}</td>
                      <td className={TD_NUM}>{brl(m.encargos)}</td>
                      <td className={TD_NUM}>{brl(m.provisoes)}</td>
                      <td className={`${TD_NUM} font-medium`}>{brl(m.custoTotal)}</td>
                      <td className={TD_NUM}>{brl(m.custoPorPessoa)}</td>
                      <td className={TD_NUM}>
                        {numero(m.horasExtras)} h · {brl(m.valorHorasExtras)}
                      </td>
                      <td className={TD_NUM}>
                        {numero(m.diasDeFalta)} d{m.horasDeAtraso > 0 ? ` · ${numero(m.horasDeAtraso)} h atraso` : ""}
                      </td>
                      <td className={TD_NUM}>{percentual(m.absenteismo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Secao>

      <Secao
        titulo="Relatório montado"
        className="mt-5"
        apoio="Escolha as colunas do cadastro, do contrato, do cálculo e das rubricas, filtre e baixe em Excel. As colunas do cálculo e das rubricas são da competência escolhida. O endereço da página guarda o relatório: salve o link para montar de novo."
      >
        <FormularioDeFiltro className="space-y-5">
          <input type="hidden" name="empresa" value={empresaId} />
          <div className="grid gap-5 lg:grid-cols-4">
            {GRUPOS.filter((grupo) => colunasDaTela.some((c) => c.grupo === grupo)).map((grupo) => (
              <fieldset key={grupo}>
                <legend className="mb-2 text-label font-medium text-fg">{grupo}</legend>
                <div className="grid gap-1.5">
                  {colunasDaTela.filter((c) => c.grupo === grupo).map((c) => (
                    <Checkbox key={c.chave} id={`col-${c.chave}`} name="col" value={c.chave} defaultChecked={escolhida.has(c.chave)} label={c.titulo} />
                  ))}
                </div>
              </fieldset>
            ))}
            {!restrito && <fieldset>
              <legend className="mb-2 text-label font-medium text-fg">Rubricas{dados.competencia ? ` de ${nomeDe(dados.competencia)}` : ""}</legend>
              {rubricasDaTela.length === 0 ? (
                <p className="text-fs-2 text-fg-muted">Sem cálculo na competência: calcule a folha para escolher rubricas.</p>
              ) : (
                <div className="grid gap-1.5 max-h-[420px] overflow-y-auto pr-1">
                  {rubricasDaTela.map((r) => (
                    <Checkbox key={r.codigo} id={`col-r-${r.codigo}`} name="col" value={colunaDaRubrica(r.codigo)} defaultChecked={escolhida.has(colunaDaRubrica(r.codigo))} label={`${r.codigo} · ${r.nome}`} />
                  ))}
                </div>
              )}
            </fieldset>}
          </div>
          {restrito && (
            <Aviso tom="neutro">
              Com o salário restrito, o relatório sai sem as colunas em dinheiro e sem as rubricas, na tela e na planilha.
            </Aviso>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <CampoForm label="Competência do cálculo" htmlFor="rel-comp">
              <Select id="rel-comp" name="comp" defaultValue={dados.competencia ?? ""}>
                {dados.competencias.length === 0 && <option value="">Nenhuma calculada</option>}
                {dados.competencias.map((c) => (
                  <option key={c.chave} value={c.chave}>
                    {c.nome}
                    {c.situacao === "FECHADA" ? "" : " (calculada, não fechada)"}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Colaboradores" htmlFor="rel-sit">
              <Select id="rel-sit" name="sit" defaultValue={pedido.situacao}>
                <option value="ATIVOS">Ativos</option>
                <option value="DESLIGADOS">Desligados</option>
                <option value="TODOS">Ativos e desligados</option>
              </Select>
            </CampoForm>
            <CampoForm label="Categoria eSocial" htmlFor="rel-cat">
              <Select id="rel-cat" name="cat" defaultValue={pedido.categoria ?? ""}>
                <option value="">Todas</option>
                {dados.categorias.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Centro de custo" htmlFor="rel-cc">
              <Select id="rel-cc" name="cc" defaultValue={pedido.centroDeCusto ?? ""}>
                <option value="">Todos</option>
                {dados.centrosDeCusto.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Função" htmlFor="rel-fun">
              <Select id="rel-fun" name="fun" defaultValue={pedido.funcao ?? ""}>
                <option value="">Todas</option>
                {dados.funcoes.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Departamento contém" htmlFor="rel-dep">
              <Input id="rel-dep" name="dep" defaultValue={pedido.departamento ?? ""} maxLength={80} />
            </CampoForm>
            {/* As duas datas numa caixa só, com os atalhos (08/12/2026, MEL-1214): eram "Admitidos de" e "Admitidos até" soltos. */}
            <CampoForm label="Admitidos entre" htmlFor="rel-admitidos" className="sm:col-span-2">
              <CampoPeriodo id="rel-admitidos" nomeDe="adDe" nomeAte="adAte" defaultDe={pedido.admitidosDe ?? ""} defaultAte={pedido.admitidosAte ?? ""} aria-label="Admitidos entre" />
            </CampoForm>
            <CampoForm label="Ordenar por" htmlFor="rel-ordem">
              <Select id="rel-ordem" name="ordem" defaultValue={pedido.ordem ?? ""}>
                <option value="">Nome</option>
                {relatorio.colunas
                  .filter((c) => c.chave !== "nome")
                  .map((c) => (
                    <option key={c.chave} value={c.chave}>
                      {c.titulo}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <div className="pb-2">
              <Checkbox id="rel-calc" name="calc" value="1" defaultChecked={pedido.soComCalculo} label="Só quem tem cálculo na competência" />
            </div>
            <div className="flex flex-wrap gap-2 lg:col-span-2">
              <Button type="submit">Montar o relatório</Button>
              <Button href={linkDaPlanilha} download variant="secondary">
                <Download className="size-4" aria-hidden />
                Baixar em Excel
              </Button>
            </div>
          </div>
        </FormularioDeFiltro>

        <p className="text-fs-2 text-fg-muted mt-5 mb-2">
          {filtros.join(" · ")} · {contarItens(relatorio.pessoas, "colaborador", "colaboradores")}
          {relatorio.linhas.length > LINHAS_NA_TELA ? ` · a tela mostra os ${LINHAS_NA_TELA} primeiros; a planilha traz todos` : ""}
        </p>
        {relatorio.linhas.length === 0 ? (
          <p className="text-fs-3 text-fg-muted">Ninguém passa nos filtros escolhidos.</p>
        ) : (
          <div className={TABELA}>
            <table className="w-full">
              <thead>
                <tr>
                  {relatorio.colunas.map((c) => (
                    <th key={c.chave} className={c.formato === "moeda" || c.formato === "numero" ? TH_NUM : TH}>
                      {c.titulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {relatorio.linhas.slice(0, LINHAS_NA_TELA).map((l, i) => (
                  <tr key={i} className={TR}>
                    {l.map((v, j) => (
                      <td key={relatorio.colunas[j].chave} className={relatorio.colunas[j].formato === "moeda" || relatorio.colunas[j].formato === "numero" ? TD_NUM : TD}>
                        {celula(v, relatorio.colunas[j].formato)}
                      </td>
                    ))}
                  </tr>
                ))}
                {totais.some((t) => t !== null) && (
                  <tr className={`${TR} font-semibold`}>
                    {totais.map((t, j) => (
                      <td key={relatorio.colunas[j].chave} className={relatorio.colunas[j].formato === "moeda" ? TD_NUM : TD}>
                        {t === null ? (j === 0 ? "Total" : "") : brl(Number(t))}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Secao>
    </PageContainer>
  );
}
