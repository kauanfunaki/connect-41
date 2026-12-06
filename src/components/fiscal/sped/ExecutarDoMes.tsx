import { notFound } from "next/navigation";
import { AlertTriangle, History, ListOrdered } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { CascoDaTabela } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { BlocoFiscal, EstadoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { AcoesDaExecucao } from "@/components/fiscal/motor/AcoesDaExecucao";
import { AcompanhamentoDaExecucao } from "@/components/fiscal/motor/AcompanhamentoDaExecucao";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_OPS } from "@/lib/ops/regras";
import { ACOES_DE_EXECUCAO, ESTADOS_DE_EXECUCAO, type ExecucaoDoMotor } from "@/lib/sped/motor";
import { doMotor } from "@/lib/fiscal/motor/leitura";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { data, dataHora, duracao } from "@/lib/fiscal/motor/formato";
import { MODOS_EXECUCAO, mesInteiro } from "@/lib/fiscal/previa/execucao";
import { ESTADO_DA_EXECUCAO } from "@/lib/fiscal/previa/doMotor";
import { formatarNumero } from "@/lib/format";
import { ErroFiscal, prepararTelaLocal } from "@/lib/fiscal/sped/local/servidor";
import { SEM_OPS, geracoesDaTela } from "@/lib/fiscal/sped/local/geracao";
import { motorDaEmpresa } from "@/lib/fiscal/sped/mesDoFiscal";
import { abaDoExecutar, hrefDoExecutar } from "@/lib/fiscal/sped/progresso";
import { PeriodoLocalSped } from "./PeriodoLocalSped";
import { SeloDoAgente } from "./SeloDoAgente";
import { GerarSpedNoMes } from "./GerarSpedNoMes";
import { FilaDoMes } from "./FilaDoMes";
import { RetentarErros } from "./RetentarErros";

type Params = Record<string, string | string[] | undefined>;

const FILTROS: CampoDeFiltro[] = [
  { chave: "estado", rotulo: "Situação", opcoes: ESTADOS_DE_EXECUCAO.map((e) => ({ value: e, label: ESTADO_DA_EXECUCAO[e] })) },
  { chave: "acao", rotulo: "Pedido", opcoes: ACOES_DE_EXECUCAO.map((a) => ({ value: a, label: MODOS_EXECUCAO[a] })) },
];

const rotuloDaExecucao = (e: ExecucaoDoMotor) => MODOS_EXECUCAO[e.acao as keyof typeof MODOS_EXECUCAO] ?? e.rotulo ?? e.acao;

/**
 * O Executar do Fiscal (04/12/2026, MIG-1056, desenho B): o "Gerar SPED" no
 * alto, com o selo do agente, e as abas Fila (as gerações pedidas pela fila do
 * Connect, e o que está na fila do motor), Execuções (o histórico do motor) e
 * Erros (os erros de extração do mês, com o Retentar erros). A extração em
 * paralelo e a instância única são da TI e ficam no Executar antigo.
 */
export async function ExecutarDoMes({ params }: { params: Params }) {
  let tela;
  // A geração do ICMS/IPI é do estabelecimento: a tela pede o recorte dele, não o consolidado.
  try { tela = await prepararTelaLocal({ ...params, obrigacao: "icms_ipi", escopo: "empresa" }, "gerar"); } catch (e) { if (e instanceof ErroFiscal && e.status === 404) notFound(); throw e; }
  const { ctx, empresa, competencia } = tela;
  const filtro = <FiltroDaEmpresa foco={tela.foco}><PeriodoLocalSped competencia={competencia} mensal /></FiltroDaEmpresa>;
  if (!empresa || !tela.contexto) return <PageContainer><PageHeader title="Execuções" />{filtro}<EscolhaAEmpresa escolha={tela.escolha} /></PageContainer>;

  const aba = abaDoExecutar(params.aba);
  const recorte = { empresa: empresa.id, competencia };
  const [dataIni, dataFim] = mesInteiro(competencia);
  const [opsLigado, geracao, daEmpresa, icms, contribuicoes, agir, gerir] = await Promise.all([
    isModuleEnabled(ctx.tenantId, MODULO_OPS),
    geracoesDaTela(ctx.tenantId, empresa, competencia),
    motorDaEmpresa(ctx.tenantId, empresa, competencia),
    podeNoModulo(ctx, "fiscal_icms_ipi", "ver"),
    podeNoModulo(ctx, "fiscal_contribuicoes", "ver"),
    podeNoModulo(ctx, "fiscal_operacao", "agir"),
    podeNoModulo(ctx, "fiscal_operacao", "gerir"),
  ]);
  const { motor, contexto, estabelecimento } = daEmpresa;
  const erros = motor ? await doMotor(() => motor.cliente.errosDeExtracao(contexto.raiz, { data_ini: dataIni, data_fim: dataFim })) : null;
  const semMotor = motor ? null : daEmpresa.motivo;
  const bloqueio = !tela.pode ? "Seu perfil consulta o Executar, mas não pede geração." : !opsLigado ? SEM_OPS : null;

  const abas = [
    { chave: "fila", rotulo: "Fila", href: hrefDoExecutar(recorte), icone: <ListOrdered /> },
    { chave: "execucoes", rotulo: "Histórico", href: hrefDoExecutar(recorte, "execucoes"), icone: <History />, ...(semMotor ? { desabilitada: true, dica: semMotor } : {}) },
    { chave: "erros", rotulo: "Erros", href: hrefDoExecutar(recorte, "erros"), icone: <AlertTriangle />, ...(semMotor ? { desabilitada: true, dica: semMotor } : erros?.dados ? { contagem: erros.dados.total } : {}) },
  ];

  let corpo: React.ReactNode;
  if (aba !== "fila" && !motor) corpo = <Aviso tom="neutro">{semMotor}</Aviso>;
  else if (aba === "execucoes" && motor) corpo = await Execucoes({ params, recorte, motor, contexto, estabelecimento, permiteAgir: agir, permiteGerir: gerir, modulos: tela.modulos });
  else if (aba === "erros" && motor) {
    const permissao = await escritaNaTela(ctx, motor, "fiscal_operacao");
    corpo = !erros || erros.erro !== null ? erros && <ErroDaLeitura falha={erros} hrefDeNovo={hrefDoExecutar(recorte, "erros")} /> : <BlocoFiscal
      titulo={erros.dados.total ? `${formatarNumero(erros.dados.total, 0)} ${erros.dados.total === 1 ? "erro de extração pendente" : "erros de extração pendentes"}` : "Nenhum erro de extração pendente"}
      descricao={erros.dados.total ? `${formatarNumero(erros.dados.rotas_inteiras, 0)} rota(s) inteira(s) · ${formatarNumero(erros.dados.documentos, 0)} documento(s)` : undefined}
      acao={permissao.visivel ? <RetentarErros raiz={contexto.raiz} estabelecimentoId={estabelecimento?.id ?? null} competencia={competencia} pode={permissao.pode && !!estabelecimento && erros.dados.total > 0} motivo={permissao.motivo ?? (!estabelecimento ? daEmpresa.motivo : null)} /> : undefined}>
      {erros.dados.truncado && <p className="mb-3 text-helper text-fg-muted">Mostrando as primeiras 1000 pendências.</p>}
      <TabelaFiscal vazio="Nenhum erro de extração pendente." descricaoVazio="A extração do mês trouxe tudo o que tentou." colunas={["Tipo", "Rota", "Documento", "Data", "Erro", "Ocorrido em"]} linhas={erros.dados.itens.map((e, i) => ({ id: `${e.route_id}-${e.cte_key ?? ""}-${i}`, celulas: [
        e.cte_key ? <Selo key="t" tom="atencao">Documento</Selo> : <Selo key="t" tom="perigo">Rota inteira</Selo>,
        e.route_id || "—",
        e.cte_key ? <span key="k" className="block max-w-40 break-all text-helper">{e.cte_key}</span> : "—",
        data(e.data_rota),
        <span key="e" className="block max-w-72 break-words">{e.erro}</span>,
        dataHora(e.ocorrido_em),
      ] }))} />
    </BlocoFiscal>;
  } else {
    // Na fila do motor também entra o que não é geração (o Retentar erros que alguém pediu).
    const naFila = motor && estabelecimento ? await doMotor(() => motor.cliente.listarExecucoes(contexto.raiz, { estado: "pendente,executando", empresa_id: estabelecimento.id, limite: 50 })) : null;
    const hrefDetalhe = (id: number) => hrefDoExecutar(recorte, "execucoes", { execucao: id });
    corpo = <>
      {naFila?.erro && <ErroDaLeitura falha={naFila} hrefDeNovo={hrefDoExecutar(recorte)} />}
      <FilaDoMes inicial={{ geracoes: geracao.geracoes, agente: geracao.agente }} empresa={empresa.id} competencia={competencia} revisao={tela.contexto.revisao} pode={tela.pode} doMotor={(naFila?.dados?.itens ?? []).filter((e) => e.empresa_id === estabelecimento?.id).map((e) => ({ id: `motor-${e.id}`, celulas: [
        <span key="p" className="block max-w-64">#{e.id} · {rotuloDaExecucao(e)}<span className="block text-helper text-fg-muted">fila do motor</span></span>,
        <span key="s" className="flex flex-col items-start gap-1"><EstadoFiscal>{ESTADO_DA_EXECUCAO[e.estado]}</EstadoFiscal>{e.travada && <Selo tom="atencao">Sem sinal do agente</Selo>}</span>,
        e.solicitado_por ?? "—",
        dataHora(e.solicitado_em),
        <AcoesDaExecucao key="a" raiz={contexto!.raiz} id={e.id} podeCancelar={e.pode_cancelar} podeDestravar={e.pode_destravar} permiteAgir={agir && motor!.escrita} permiteGerir={gerir && motor!.escrita} hrefDetalhe={hrefDetalhe(e.id)} />,
      ] }))} />
    </>;
  }

  const conteudo = <PageContainer>
    <PageHeader title="Execuções" action={<div className="flex flex-wrap items-center gap-3">
      <SeloDoAgente agente={geracao.agente} />
      <GerarSpedNoMes empresa={empresa.id} competencia={competencia} revisao={tela.contexto.revisao} obrigacoes={{ icms, contribuicoes }} bloqueio={bloqueio} />
    </div>} />
    {filtro}
    {bloqueio && <Aviso tom="atencao" className="mb-4">{bloqueio}</Aviso>}
    <AbasDeLink className="mb-5" aria-label="Seções do Executar" ativa={aba} abas={abas} />
    <div className="space-y-5">{corpo}</div>
  </PageContainer>;
  return <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{conteudo}</EmpresaDaTela>;
}

/** A aba Execuções: o histórico do motor da empresa no mês, com o log de uma execução aberta. */
async function Execucoes({ params, recorte, motor, contexto, estabelecimento, permiteAgir, permiteGerir, modulos }: {
  params: Params;
  recorte: { empresa: string; competencia: string };
  motor: NonNullable<Awaited<ReturnType<typeof motorDaEmpresa>>["motor"]>;
  contexto: NonNullable<Awaited<ReturnType<typeof motorDaEmpresa>>["contexto"]>;
  estabelecimento: Awaited<ReturnType<typeof motorDaEmpresa>>["estabelecimento"];
  permiteAgir: boolean;
  permiteGerir: boolean;
  modulos: string[];
}) {
  if (!estabelecimento) return <Aviso tom="neutro">Esta empresa não está cadastrada no motor SPED.</Aviso>;
  const cursor = param(params, "cursor") ?? null;
  const estado = param(params, "estado");
  const acao = param(params, "acao");
  const estadoValido = estado && (ESTADOS_DE_EXECUCAO as readonly string[]).includes(estado) ? estado : undefined;
  const acaoValida = acao && (ACOES_DE_EXECUCAO as readonly string[]).includes(acao) ? acao : undefined;
  const lista = await doMotor(() => motor.cliente.listarExecucoes(contexto.raiz, { estado: estadoValido, acao: acaoValida, competencia: contexto.competencia, empresa_id: estabelecimento.id, limite: 50, cursor }));
  const execucoes = (lista.dados?.itens ?? []).filter((e) => e.empresa_id === estabelecimento.id);
  const idAberto = Number(param(params, "execucao"));
  const detalhe = Number.isSafeInteger(idAberto) && idAberto > 0
    ? await doMotor(async () => {
      const e = await motor.cliente.obterExecucao(contexto.raiz, idAberto);
      if (e.empresa_id !== estabelecimento.id) return null;
      return { e, log: await motor.cliente.logDaExecucao(contexto.raiz, idAberto, 200) };
    })
    : null;
  const hrefDe = (extra: Record<string, string | number | undefined>) => hrefDoExecutar(recorte, "execucoes", { estado: estadoValido, acao: acaoValida, ...extra });
  const linhas = execucoes.map((e) => ({ id: String(e.id), celulas: [
    <span key="p" className="block max-w-64">#{e.id} · {rotuloDaExecucao(e)}{e.solicitado_por && <span className="block text-helper text-fg-muted">por {e.solicitado_por}</span>}</span>,
    `${data(e.data_ini)} a ${data(e.data_fim)}`,
    <span key="s" className="flex flex-col items-start gap-1"><EstadoFiscal>{ESTADO_DA_EXECUCAO[e.estado]}</EstadoFiscal>{e.travada && <Selo tom="atencao">Sem sinal do agente</Selo>}</span>,
    dataHora(e.iniciado_em ?? e.solicitado_em),
    duracao(e.iniciado_em, e.concluido_em),
    <span key="r" className="block max-w-60 text-helper">{e.mensagem ?? "—"}{modulos.includes("fiscal_entregas") && e.arquivo_ids.map((id) => <Button key={id} href={hrefDoMotor("/sped-fiscal/motor/entregas", contexto, { arquivo: id })} size="xs" variant="link">SPED #{id}</Button>)}</span>,
    <AcoesDaExecucao key="a" raiz={contexto.raiz} id={e.id} podeCancelar={e.pode_cancelar} podeDestravar={e.pode_destravar} permiteAgir={permiteAgir && motor.escrita} permiteGerir={permiteGerir && motor.escrita} hrefDetalhe={hrefDe({ execucao: e.id, cursor: cursor ?? undefined })} />,
  ] }));
  return <>
    {detalhe?.erro && <ErroDaLeitura falha={detalhe} />}
    {detalhe?.dados && <AcompanhamentoDaExecucao key={detalhe.dados.e.id} raiz={contexto.raiz} inicial={detalhe.dados.e} logInicial={detalhe.dados.log.texto} truncadoInicial={detalhe.dados.log.truncado} />}
    {detalhe && !detalhe.erro && !detalhe.dados && <Aviso tom="atencao">Execução não encontrada nesta empresa.</Aviso>}
    {lista.erro && <ErroDaLeitura falha={lista} hrefDeNovo={hrefDe({})} />}
    <CascoDaTabela contagem={`${execucoes.length} execução(ões) nesta página`} filtros={<FiltrosDaTela naBarra campos={FILTROS} />}>
      <TabelaFiscal vazio="Nenhuma execução neste filtro." descricaoVazio="Troque o filtro ou a competência." colunas={["Pedido", "Período", "Situação", "Início", "Duração", "Resultado", "Ações"]} linhas={linhas} />
    </CascoDaTabela>
    {(cursor || lista.dados?.proximo_cursor) && <div className="flex flex-wrap gap-3">
      {cursor && <Button variant="secondary" size="sm" href={hrefDe({})}>Voltar ao início</Button>}
      {lista.dados?.proximo_cursor && <Button variant="secondary" size="sm" href={hrefDe({ cursor: lista.dados.proximo_cursor })}>Próxima página</Button>}
    </div>}
  </>;
}
