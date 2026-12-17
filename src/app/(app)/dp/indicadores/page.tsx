import Link from "next/link";
import { BadgeDollarSign, ChartColumn, Scale, TableProperties } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { PilulaDeCompetencia, PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { EmptyState } from "@/components/ui/EmptyState";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { Button } from "@/components/ui/Button";
import { ColunasDoPeriodo, janelaDeMeses, mesCurtoDe, type SerieDoPeriodo } from "@/components/shared/ColunasDoPeriodo";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FaixaComDicas } from "@/components/indicadoresRH/FaixaComDicas";
import { abrirTelaDeEmpresaDoDp2, brl, nomeDaCompetencia } from "@/lib/dp2/tela";
import { hojeIso } from "@/lib/datas/calendario";
import { podeNoModulo } from "@/lib/auth/modulo";
import { dadosDoRelatorioMontado, indicadoresDaEmpresa } from "@/lib/dp2/indicadoresServidor";
import { resumoDoPeriodo } from "@/lib/dp2/indicadores";
import { colunaDaRubrica, COLUNAS, COLUNAS_PADRAO, COLUNAS_SEM_VALORES, GRUPOS, lerPedido, montarRelatorio, parametrosDoPedido, pedidoSemValores, totaisDoRelatorio, type Formato, type Valor } from "@/lib/dp2/relatorioMontado";
import { Aviso } from "@/components/ui/Aviso";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { regimeDaCategoria } from "@/lib/dp2/categorias";
import { TransparenciaSalarial } from "@/components/dp2/TransparenciaSalarial";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { PainelDeColunas } from "./PainelDeColunas";
import { Card } from "@/components/ui/Card";

/**
 * Indicadores e relatórios do DP (01/12/2026, funcionalidade-865; no padrão
 * desde 09/12/2026, MEL-1280): o Dashboard Gerencial e o Gerenciador de
 * Relatórios da Domínio, de uma empresa por vez, no módulo do Painel do DP.
 *
 * Três abas pelo endereço (`?aba=`), com papéis e nomes separados dos
 * Indicadores de RH da Gestão (X23 escolha B): "Custos da folha" (a série dos
 * 12 meses fechados: faixa de totais com o "?" de cada termo, gráficos e a
 * tabela no casco — D-IND-2), "Relatório montado" (a tabela já com as colunas
 * padrão; colunas no painel "Colunas ▾", filtros no Filtros e as pílulas na
 * barra — D-IND-1) e "Transparência salarial" (R2). Um "Exportar ▾" por aba
 * (X18). Sem o voltar no cabeçalho (15/12/2026, MEL-1349): a tela é item do menu.
 */

const LINHAS_NA_TELA = 50;
const numero = (v: number, casas = 2) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas });
const percentual = (v: number) => `${numero(v)}%`;
// Os gráficos de custo e de pessoas (MEL-1382, 16/12/2026): a janela tem pelo
// menos 6 meses, e o mês sem folha fechada aparece como vaga.
const SERIES_DO_CUSTO: SerieDoPeriodo[] = [
  { rotulo: "Proventos", cor: "var(--c41-brand-700)" },
  { rotulo: "Provisões", cor: "var(--c41-brand-500)" },
  { rotulo: "Encargos", cor: "var(--c41-brand-300)" },
];
const baseDoMes = (competencia: string) => ({ chave: competencia, mes: mesCurtoDe(competencia), ano: Number(competencia.slice(0, 4)), vazio: "sem folha fechada" });
const variacao = (antes: number | undefined, depois: number) => (antes ? ((depois - antes) / antes) * 100 : null);
const diferenca = (d: number) => (d === 0 ? "igual ao mês anterior" : `${d > 0 ? "+" : "−"}${Math.abs(d)} sobre o mês anterior`);
function legendaDoUltimo(competencia: string, comparacao: number | string | null): string {
  const mes = `${mesCurtoDe(competencia)}/${competencia.slice(0, 4)}`;
  if (comparacao === null) return mes;
  if (typeof comparacao === "string") return `${mes} · ${comparacao}`;
  return `${mes} · ${comparacao >= 0 ? "+" : "−"}${percentual(Math.abs(comparacao))} sobre o mês anterior`;
}
const nomeDe = (competencia: string) => nomeDaCompetencia(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)));
const ehNumero = (f: Formato) => f === "moeda" || f === "numero";

function celula(v: Valor, formato: Formato): string {
  if (v === null || v === "") return "—";
  if (formato === "moeda") return brl(Number(v));
  if (formato === "numero") return numero(Number(v));
  if (formato === "data" && typeof v === "string") return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  return String(v);
}

type Parametros = Record<string, string | string[] | undefined>;
type Aba = "custos" | "relatorio" | "transparencia";

/** A definição de cada termo, no "?" (X7: na dica, sem texto embaixo). */
const DICAS = {
  custo: "Proventos + encargos (com o FGTS) + provisões, somados nas competências mensais fechadas. São os totais gravados no cálculo de cada competência, os mesmos da tela da competência.",
  encargos: "Os encargos da empresa gravados no cálculo de cada competência, com o FGTS.",
  provisoes: "O que a empresa reserva a cada mês para as férias e o 13º, com os encargos sobre eles.",
  pessoas: "Quem teve cálculo na última competência mensal fechada; a média é a dos meses do período.",
  movimento: "Quantos entraram e quantos saíram nos meses fechados do período.",
  horasExtras: "As horas extras das linhas do holerite (as pagas na folha), em horas e em reais.",
  faltas: "Horas de falta e de atraso das linhas do holerite sobre as horas do contrato, na média dos meses. Os afastamentos (S-2230) ficam em Gestão › Indicadores de RH.",
};

export default async function IndicadoresDoDp2({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const empresaPedida = Array.isArray(params.empresa) ? params.empresa[0] : params.empresa;
  const abaPedida = Array.isArray(params.aba) ? params.aba[0] : params.aba;
  const aba: Aba = abaPedida === "relatorio" || abaPedida === "transparencia" ? abaPedida : "custos";
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_painel", empresaPedida);
  const cabecalho = (acao?: React.ReactNode) => (
    <PageHeader title="Indicadores e relatórios" subtitle={tela.empresa ? tela.empresa.nome : undefined} action={acao} />
  );
  if (!tela.empresa) {
    return (
      <PageContainer>
        {cabecalho()}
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
  // Cada aba lê só o que mostra.
  const [meses, dados, veRh] = await Promise.all([
    aba !== "custos" ? [] : restrito ? [] : indicadoresDaEmpresa(tela.tenantId, empresaId),
    aba === "relatorio" ? dadosDoRelatorioMontado(tela.tenantId, empresaId, pedido, hojeIso()) : null,
    podeNoModulo(tela.ctx, "gestao_indicadores_rh", "ver"),
  ]);

  const daEmpresa = (extra: Record<string, string> = {}) => new URLSearchParams({ empresa: empresaId, ...extra }).toString();
  const abas = [
    { chave: "custos", rotulo: "Custos da folha", href: `/dp/indicadores?${daEmpresa()}`, icone: <BadgeDollarSign /> },
    { chave: "relatorio", rotulo: "Relatório montado", href: `/dp/indicadores?${daEmpresa({ aba: "relatorio" })}`, icone: <TableProperties /> },
    { chave: "transparencia", rotulo: "Transparência salarial", href: `/dp/indicadores?${daEmpresa({ aba: "transparencia" })}`, icone: <Scale /> },
  ];
  // O link cruzado com a Gestão (X23): cada tela diz onde está a outra conta.
  const paraOsIndicadoresDeRh = veRh ? (
    <p className="mt-4 text-helper text-fg-muted">
      Quadro de pessoas, rotatividade e afastamentos de todas as empresas:{" "}
      <Link href={`/indicadores-rh?${new URLSearchParams({ empresa: empresaId }).toString()}`} className="font-medium text-brand hover:underline">
        Gestão › Indicadores de RH
      </Link>
      .
    </p>
  ) : null;

  let acaoDoCabecalho: React.ReactNode;
  let corpo: React.ReactNode;

  if (aba === "custos") {
    const resumo = resumoDoPeriodo(meses);
    const porCompetencia = new Map(meses.map((m) => [m.competencia, m]));
    const janela = janelaDeMeses(meses.map((m) => m.competencia));
    const ultimo = meses[meses.length - 1];
    const penultimo = meses.length > 1 ? meses[meses.length - 2] : undefined;
    if (!restrito && meses.length > 0) acaoDoCabecalho = <BotaoDeExportar href={`/dp/indicadores/exportar?${daEmpresa({ aba: "custos" })}`} descricoes={{ xlsx: "Os 12 meses fechados, com a linha de total, em Excel." }} />;
    corpo = restrito ? (
      <Aviso tom="neutro">
        <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
      </Aviso>
    ) : meses.length === 0 ? (
      <Card>
        <EmptyState
          icon={<ChartColumn />}
          title="Nenhuma competência mensal fechada"
          description="Os custos da folha aparecem conforme as folhas da empresa são fechadas em Competência do mês."
          action={
            <Button href="/dp/competencia" variant="secondary" size="sm">
              Ir para Competência do mês
            </Button>
          }
        />
      </Card>
    ) : (
      <>
        <FaixaComDicas
          itens={[
            {
              rotulo: `Custo total (${resumo.meses} meses)`,
              valor: brl(resumo.custoTotal),
              detalhe: resumo.variacaoDoCusto === null ? undefined : `${resumo.variacaoDoCusto >= 0 ? "Subiu" : "Caiu"} ${percentual(Math.abs(resumo.variacaoDoCusto))} do primeiro ao último mês`,
              dica: DICAS.custo,
            },
            { rotulo: "Encargos no período", valor: brl(resumo.encargos), dica: DICAS.encargos },
            { rotulo: "Pessoas na folha", valor: numero(resumo.pessoasNoFim, 0), detalhe: `média de ${numero(resumo.mediaDePessoas, 1)} no período`, dica: DICAS.pessoas },
            { rotulo: "Admissões · desligamentos", valor: `${resumo.admissoes} · ${resumo.desligamentos}`, dica: DICAS.movimento },
            { rotulo: "Horas extras pagas", valor: `${numero(resumo.horasExtras)} h`, detalhe: brl(resumo.valorHorasExtras), dica: DICAS.horasExtras },
            // "Faltas e atrasos" (X23): era "Absenteísmo", o mesmo nome de outra conta na Gestão.
            { rotulo: "Faltas e atrasos (média)", valor: percentual(resumo.absenteismoMedio), dica: DICAS.faltas },
          ]}
        />
        <div className="grid gap-6 lg:grid-cols-2 mb-5">
          <ColunasDoPeriodo
            titulo="Custo total por mês"
            descricao="Proventos + encargos + provisões de cada folha fechada"
            eixoVertical="Custo do mês (R$)"
            series={SERIES_DO_CUSTO}
            resumo={ultimo ? { valor: brl(ultimo.custoTotal), legenda: legendaDoUltimo(ultimo.competencia, variacao(penultimo?.custoTotal, ultimo.custoTotal)) } : undefined}
            meses={janela.map((c) => {
              const m = porCompetencia.get(c);
              return { ...baseDoMes(c), valor: m ? m.custoTotal : null, partes: m ? [m.proventos, m.provisoes, m.encargos] : undefined };
            })}
            formatar={(v) => brl(v)}
          />
          <ColunasDoPeriodo
            titulo="Pessoas na folha por mês"
            descricao="Quem teve cálculo na folha do mês, com as entradas e saídas"
            eixoVertical="Pessoas"
            legendaExtra={
              <>
                <li className="flex items-center gap-1.5"><span className="font-semibold text-success-fg">+</span>Admissões</li>
                <li className="flex items-center gap-1.5"><span className="font-semibold text-danger-fg">−</span>Desligamentos</li>
              </>
            }
            resumo={ultimo ? { valor: `${ultimo.pessoas} ${ultimo.pessoas === 1 ? "pessoa" : "pessoas"}`, legenda: legendaDoUltimo(ultimo.competencia, penultimo ? diferenca(ultimo.pessoas - penultimo.pessoas) : null) } : undefined}
            meses={janela.map((c) => {
              const m = porCompetencia.get(c);
              return {
                ...baseDoMes(c),
                valor: m ? m.pessoas : null,
                dica: m ? `${m.admissoes} admissão(ões), ${m.desligamentos} desligamento(s)` : undefined,
                rodape: m && (m.admissoes > 0 || m.desligamentos > 0) ? (
                  <>
                    {m.admissoes > 0 && <span className="text-success-fg">+{m.admissoes}</span>}
                    {m.admissoes > 0 && m.desligamentos > 0 && " "}
                    {m.desligamentos > 0 && <span className="text-danger-fg">−{m.desligamentos}</span>}
                  </>
                ) : undefined,
              };
            })}
            formatar={(v) => numero(v, 0)}
            formatarCurto={(v) => numero(v, 1)}
          />
        </div>
        <CascoDaTabela contagem={contarItens(meses.length, "competência fechada", "competências fechadas")}>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th>Competência</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Admissões</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Desligamentos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Proventos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>
                    <span className="inline-flex items-center gap-1">
                      Encargos <AjudaDoCampo texto={DICAS.encargos} rotulo="Encargos" />
                    </span>
                  </th>
                  <th className={COLUNA_PELO_CONTEUDO}>
                    <span className="inline-flex items-center gap-1">
                      Provisões <AjudaDoCampo texto={DICAS.provisoes} rotulo="Provisões" />
                    </span>
                  </th>
                  <th className={COLUNA_PELO_CONTEUDO}>Custo total</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Por pessoa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Horas extras</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Faltas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>
                    <span className="inline-flex items-center gap-1">
                      Faltas e atrasos <AjudaDoCampo texto={DICAS.faltas} rotulo="Faltas e atrasos" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.competencia} className="relative">
                    <td>
                      {/* A linha inteira abre a competência. */}
                      <Link href={`/dp/competencia/${m.competenciaId}`} aria-label={`Abrir a competência de ${nomeDe(m.competencia)}`} className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
                        {nomeDe(m.competencia)}
                      </Link>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.pessoas}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.admissoes}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.desligamentos}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(m.proventos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(m.encargos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(m.provisoes)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-medium`}>{brl(m.custoTotal)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(m.custoPorPessoa)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      {numero(m.horasExtras)} h · {brl(m.valorHorasExtras)}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      {numero(m.diasDeFalta)} d{m.horasDeAtraso > 0 ? ` · ${numero(m.horasDeAtraso)} h atraso` : ""}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{percentual(m.absenteismo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </CascoDaTabela>
      </>
    );
  } else if (aba === "relatorio" && dados) {
    const colunasDaTela = restrito ? COLUNAS_SEM_VALORES : COLUNAS;
    const pedidoUsado = { ...pedido, competencia: dados.competencia };
    const relatorio = montarRelatorio(dados.pessoas, pedidoUsado, new Map(dados.rubricas.map((r) => [r.codigo, r.nome])));
    const totais = totaisDoRelatorio(relatorio);
    // As rubricas pedidas que não saíram nesta competência continuam marcadas (a coluna fica vazia).
    const rubricasDaTela = [
      ...dados.rubricas,
      ...pedido.colunas.filter((c) => c.startsWith("r:") && !dados.rubricas.some((r) => colunaDaRubrica(r.codigo) === c)).map((c) => ({ codigo: c.slice(2), nome: "não saiu nesta competência", tipo: "" })),
    ];
    const grupos = [
      ...GRUPOS.map((grupo) => ({ grupo, colunas: colunasDaTela.filter((c) => c.grupo === grupo).map((c) => ({ chave: c.chave, titulo: c.titulo })) })).filter((g) => g.colunas.length > 0),
      ...(!restrito && rubricasDaTela.length > 0
        ? [{ grupo: `Rubricas${dados.competencia ? ` de ${nomeDe(dados.competencia)}` : ""}`, colunas: rubricasDaTela.map((r) => ({ chave: colunaDaRubrica(r.codigo), titulo: `${r.codigo} · ${r.nome}` })) }]
        : []),
    ];
    const padrao = restrito ? pedidoSemValores(lerPedido({})).colunas : COLUNAS_PADRAO;
    const departamentos = [...new Set(dados.pessoas.map((p) => p.vinculo?.departamento ?? p.departamento).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const campos: CampoDeFiltro[] = [
      {
        chave: "sit",
        rotulo: "Colaboradores",
        padrao: "ATIVOS",
        opcoes: [
          { value: "ATIVOS", label: "Ativos" },
          { value: "DESLIGADOS", label: "Desligados" },
          { value: "TODOS", label: "Ativos e desligados" },
        ],
      },
      { chave: "cat", rotulo: "Categoria eSocial", vazioLabel: "Todas", opcoes: dados.categorias.map((c) => ({ value: c, label: c })) },
      { chave: "cc", rotulo: "Centro de custo", vazioLabel: "Todos", opcoes: dados.centrosDeCusto.map((c) => ({ value: c.id, label: c.nome })) },
      { chave: "fun", rotulo: "Função", vazioLabel: "Todas", opcoes: dados.funcoes.map((f) => ({ value: f.id, label: f.nome })) },
      { chave: "dep", rotulo: "Departamento", vazioLabel: "Todos", opcoes: departamentos.map((d) => ({ value: d, label: d })) },
      { chave: "calc", rotulo: "Cálculo na competência", vazioLabel: "Com e sem cálculo", opcoes: [{ value: "1", label: "Só quem tem cálculo" }] },
      { chave: "ordem", rotulo: "Ordenar por", vazioLabel: "Nome", opcoes: relatorio.colunas.filter((c) => c.chave !== "nome").map((c) => ({ value: c.chave, label: c.titulo })) },
    ];
    const competencias = dados.competencias.map((c) => c.chave).sort();
    const exportar = `/dp/indicadores/exportar?${parametrosDoPedido(pedidoUsado, { empresa: empresaId, aba: "relatorio" }).toString()}`;
    corpo = (
      <>
        {restrito && (
          <Aviso tom="neutro" className="mb-3">
            Com o salário restrito, o relatório sai sem as colunas em dinheiro e sem as rubricas, na tela e na planilha.
          </Aviso>
        )}
        <CascoDaTabela
          contagem={contarItens(relatorio.pessoas, "colaborador", "colaboradores")}
          fora={relatorio.linhas.length > LINHAS_NA_TELA ? <span className="text-helper text-fg-muted">a tela mostra os {LINHAS_NA_TELA} primeiros; a planilha traz todos</span> : undefined}
          filtros={<FiltrosDaTela naBarra campos={campos} />}
          acoes={
            <>
              <PainelDeColunas grupos={grupos} escolhidas={pedido.colunas} padrao={padrao} />
              {dados.competencia ? (
                <PilulaDeCompetencia intervalo={false} de={dados.competencia} nomeDe="comp" min={competencias[0]} max={competencias[competencias.length - 1]} ligada />
              ) : (
                <PilulaDeCompetencia intervalo={false} de={hojeIso().slice(0, 7)} nomeDe="comp" disabled />
              )}
              <PilulaDePeriodo rotulo="Admitidos" de={pedido.admitidosDe ?? ""} ate={pedido.admitidosAte ?? ""} nomeDe="adDe" nomeAte="adAte" vazio="Qualquer data" />
              <BotaoDeExportar href={exportar} descricoes={{ xlsx: "As colunas e os filtros escolhidos, com todos os colaboradores, em Excel." }} />
            </>
          }
        >
          {relatorio.linhas.length === 0 ? (
            <EmptyState icon={<TableProperties />} title="Ninguém passa nos filtros escolhidos" description="Tire um filtro na barra ou troque a competência." />
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    {relatorio.colunas.map((c) => (
                      <th key={c.chave} className={c.chave === "nome" ? "" : COLUNA_PELO_CONTEUDO}>
                        {c.titulo}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {relatorio.linhas.slice(0, LINHAS_NA_TELA).map((l, i) => (
                    <tr key={i}>
                      {l.map((v, j) => (
                        <td key={relatorio.colunas[j].chave} className={relatorio.colunas[j].chave === "nome" ? "font-medium text-fg" : `${COLUNA_PELO_CONTEUDO} ${ehNumero(relatorio.colunas[j].formato) ? "tabular-nums" : ""}`}>
                          {celula(v, relatorio.colunas[j].formato)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {totais.some((t) => t !== null) && (
                    <tr className="font-semibold">
                      {totais.map((t, j) => (
                        <td key={relatorio.colunas[j].chave} className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                          {t === null ? (j === 0 ? "Total" : "") : brl(Number(t))}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </>
    );
  } else {
    // R2: a Transparência salarial mora aqui (09/12/2026, MEL-1280); saiu de
    // DP › Colaboradores. Com o salário restrito, não aparece.
    const pessoas = restrito ? [] : await colaboradoresDaEmpresa(tela.tenantId, empresaId);
    const temClt = pessoas.some((p) => p.dp2Vinculo && !p.dismissalDate && p.active && regimeDaCategoria(p.dp2Vinculo.categoria) === "CLT");
    corpo = restrito ? (
      <VazioDeSecao icone={<Scale />} className="p-4 bg-surface border border-border rounded-lg">
        <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
      </VazioDeSecao>
    ) : temClt ? (
      <TransparenciaSalarial tenantId={tela.tenantId} pessoas={pessoas} escondeSalario={false} />
    ) : (
      <VazioDeSecao icone={<Scale />} className="p-4 bg-surface border border-border rounded-lg">
        O relatório da Lei 14.611/2023 conta os empregados (CLT) ativos com contrato, e a empresa ainda não tem nenhum.
      </VazioDeSecao>
    );
  }

  return (
    <PageContainer>
      {cabecalho(acaoDoCabecalho)}
      <FiltroDaEmpresa foco={tela.foco} />
      <AbasDeLink abas={abas} ativa={aba} />
      {corpo}
      {paraOsIndicadoresDeRh}
    </PageContainer>
  );
}

