import Link from "next/link";
import { CalendarCheck, CalendarClock, CalendarRange, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AvisoDaPessoaForaDaTela } from "@/components/dp2/AvisoDaPessoaForaDaTela";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { pessoaPedidaForaDaTela } from "@/lib/dp/irParaODpServidor";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { Pagination } from "@/components/shared/Pagination";
import { PrazoDaLinha, situacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { MaisAcoesDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { NOME_DA_SITUACAO_DO_PERIODO, periodoSugerido, periodosAquisitivos, type SituacaoDoPeriodo } from "@/lib/dp2/periodosDeFerias";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";
import { acertarPagamentoDasFeriasAction, excluirFeriasAction, gravarFeriasAction } from "../actions";
import { Recibo, type LinhaDeRecibo } from "@/components/dp2/Recibo";
import { formatCalendarDate } from "@/lib/format";
import { semVinculo } from "@/lib/dp2/categorias";
import { colaboradoresDaEmpresa, mediaDaPessoa, periodosDaPessoa, tabelasDoEscritorio, vinculoDoMotor } from "@/lib/dp2/servidor";
import { calcularFerias } from "@/lib/dp2/ferias";
import { lerInteiro } from "@/lib/dp2/entrada";
import { tabelasDaCompetencia } from "@/lib/dp2/tabelas";
import { abrirTelaDeEmpresaDoDp2, brl } from "@/lib/dp2/tela";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { JanelaDeFerias, type DeduzidosDasFerias } from "./JanelaDeFerias";
import { faltasNoPeriodo } from "./deduzidos";

type Params = {
  empresa?: string;
  pessoa?: string;
  inicio?: string;
  dias?: string;
  abono?: string;
  faltas?: string;
  aquisitivo?: string;
  programar?: string;
  aba?: string;
  search?: string;
  page?: string;
  recibo?: string;
  acertar?: string;
};

type Aba = "a-vencer" | "programadas" | "gozadas";
const ABAS: Aba[] = ["a-vencer", "programadas", "gozadas"];
const POR_PAGINA = 30;
const DIA = 86_400_000;
/** A janela do "perto de vencer" do concessivo, a mesma dos Indicadores de férias. */
const DIAS_DE_ATENCAO = 60;

const TOM_DO_PERIODO: Record<SituacaoDoPeriodo, TomDoSelo> = { EM_AQUISICAO: "neutro", A_GOZAR: "atencao", EM_DOBRO: "perigo", QUITADO: "sucesso" };
const dataIso = (d: Date) => d.toISOString().slice(0, 10);
const comoData = (s: string) => formatCalendarDate(new Date(`${s}T00:00:00.000Z`));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** A busca pelo nome, sem acento nem caixa: a entrada não vira regex. */
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/**
 * Férias no DP (11/11/2026): o recibo de férias de um colaborador, com a
 * média das variáveis das competências fechadas e a memória de cada verba.
 * Desde 25/11/2026 (funcionalidade-745, entrega 2.1) grava as férias no
 * período aquisitivo, e a folha dos meses do gozo lança a parte de cada mês.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas FER1, FER2, FER3, X9, X12 e X16 da
 * página de opções do DP) a tela é a lista no casco, com as abas "A vencer ·
 * Programadas · Gozadas", e "+ Programar férias" abre a janela que simula
 * enquanto se preenche (`JanelaDeFerias`). A linha abre o recibo; o "⋯" leva o
 * "Acertar a data do pagamento" e o Excluir. Era o simulador no alto, a lista
 * das gravadas no fim (cortada em 50) e o acerto num formulário solto.
 */
export default async function FeriasDoDp2({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_ferias", params.empresa);
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title="Férias" />
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EmptyState icon={<CalendarClock />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const empresaId = tela.empresa.id;
  const aba: Aba = ABAS.includes(params.aba as Aba) ? (params.aba as Aba) : "a-vencer";
  const raiz = `/dp/ferias?empresa=${empresaId}`;
  const daAba = (a: Aba) => (a === "a-vencer" ? raiz : `${raiz}&aba=${a}`);
  const fecharHref = `${daAba(aba)}${params.search ? `&search=${encodeURIComponent(params.search)}` : ""}${params.page ? `&page=${params.page}` : ""}`;

  const pessoas = (await colaboradoresDaEmpresa(tela.tenantId, empresaId)).filter((p) => p.dp2Vinculo && !p.dismissalDate && !semVinculo(p.dp2Vinculo.categoria));
  const pessoa = params.pessoa ? pessoas.find((p) => p.id === params.pessoa) : undefined;
  // A pessoa do atalho que não está na lista (sem contrato, desligada, sem vínculo, outra empresa): a tela diz por quê (08/12/2026, BUG-1273).
  const foraDaTela = params.pessoa && !pessoa ? await pessoaPedidaForaDaTela(tela.ctx, params.pessoa, "ferias", empresaId) : null;

  // O salário restrito (a regra em src/lib/dp2/salarioRestrito.ts), como em
  // Colaboradores e na Competência — decisão do Kauan de 08/12/2026 (BUG-1273,
  // item 13): restrito, a simulação (o recibo, tirado do salário) não sai, e o
  // 1/3 pago e o líquido das gravadas ficam "Restrito".
  const restrito = await salarioRestrito(tela.ctx, "dp2_ferias", tela.setores, tela.empresa.id);

  // Todas as férias da empresa, de uma vez: as abas, as contagens e os
  // períodos aquisitivos saem daqui, sem uma consulta por pessoa.
  const hoje = new Date();
  const hojeIso = dataIso(hoje);
  const todas = await getPrisma().dp2Ferias.findMany({
    where: { tenantId: tela.tenantId, companyId: empresaId },
    select: {
      id: true,
      personId: true,
      aquisitivoInicio: true,
      aquisitivoFim: true,
      inicioGozo: true,
      diasGozo: true,
      diasAbono: true,
      faltas: true,
      terco: true,
      tercoAbono: true,
      dataPagamento: true,
      liquido: true,
      recibo: true,
      person: { select: { name: true } },
    },
    orderBy: { inicioGozo: "desc" },
  });
  const fimDoGozo = (g: { inicioGozo: Date; diasGozo: number }) => new Date(g.inicioGozo.getTime() + (g.diasGozo - 1) * DIA);
  const programadas = todas.filter((g) => dataIso(fimDoGozo(g)) >= hojeIso).reverse();
  const gozadas = todas.filter((g) => dataIso(fimDoGozo(g)) < hojeIso);
  const doPeriodo = new Map<string, typeof todas>();
  for (const g of todas) doPeriodo.set(g.personId, [...(doPeriodo.get(g.personId) ?? []), g]);
  const aVencer = pessoas
    .flatMap((p) =>
      p.admissionDate
        ? periodosAquisitivos(
            p.admissionDate,
            hoje,
            (doPeriodo.get(p.id) ?? []).map((g) => ({ aquisitivoInicio: dataIso(g.aquisitivoInicio), diasGozo: g.diasGozo, diasAbono: g.diasAbono, faltas: g.faltas, terco: Number(g.terco), tercoAbono: Number(g.tercoAbono) })),
            p.dismissalDate,
          )
            .filter((x) => x.situacao === "A_GOZAR" || x.situacao === "EM_DOBRO")
            .map((x) => ({ pessoa: p, periodo: x }))
        : [],
    )
    .sort((a, b) => (a.periodo.concessivoFim < b.periodo.concessivoFim ? -1 : 1));

  const termo = params.search?.trim() ? semAcento(params.search.trim()) : "";
  const casa = (nome: string) => !termo || semAcento(nome).includes(termo);
  const pagina = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const fatia = <T,>(lista: T[]) => lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const podeProgramar = tela.podeAgir && !restrito && pessoas.length > 0;
  const programarHref = (personId?: string) => `${raiz}${aba === "a-vencer" ? "" : `&aba=${aba}`}&programar=1${personId ? `&pessoa=${personId}` : ""}`;
  const cabecalho = (
    <PageHeader
      title="Férias"
      action={
        pessoas.length > 0 && !restrito && (tela.podeAgir || tela.semFolha) ? (
          tela.podeAgir ? (
            <Button href={programarHref()} scroll={false}>
              <Plus size={14} aria-hidden="true" />
              Programar férias
            </Button>
          ) : (
            // Quem chega pelo "Também em…" vê o botão desabilitado com o motivo (BUG-1273).
            <Button disabled title={tela.semFolha ?? undefined}>
              <Plus size={14} aria-hidden="true" />
              Programar férias
            </Button>
          )
        ) : undefined
      }
    />
  );

  // ─── A janela de programar (o simulador de antes) ────────────────────────
  const abreJanela = podeProgramar && (params.programar === "1" || !!pessoa);
  let janela: React.ReactNode = null;
  if (abreJanela) {
    const inicio = ISO.test(params.inicio ?? "") ? params.inicio! : null;
    const abono = Math.max(0, lerInteiro(params.abono ?? "0") ?? 0);
    let deduzidos: DeduzidosDasFerias | null = null;
    let recibo: React.ReactNode = <VazioDeSecao>Escolha o colaborador e o início do gozo: o recibo aparece aqui.</VazioDeSecao>;
    let podeGravar = false;
    let maximoDoAbono = 10;
    if (pessoa && inicio) {
      // Para gravar, vale a situação no dia em que o gozo começa (dá para programar férias futuras).
      const periodosNoGozo = await periodosDaPessoa(tela.tenantId, pessoa, new Date(`${inicio}T00:00:00.000Z`));
      const comSaldo = periodosNoGozo.filter((p) => p.situacao === "A_GOZAR");
      const sugerido = periodoSugerido(periodosNoGozo);
      const automatico = sugerido?.situacao === "A_GOZAR" ? sugerido : (comSaldo[0] ?? null);
      const periodo = comSaldo.find((p) => p.inicio === params.aquisitivo) ?? automatico;
      const faltasAuto = periodo ? await faltasNoPeriodo(tela.tenantId, pessoa.id, periodo.inicio, periodo.fim) : 0;
      const faltas = Math.max(0, lerInteiro(params.faltas ?? "") ?? faltasAuto);
      const direito = diasDeFeriasPorFaltas(faltas);
      const saldo = periodo ? Math.max(0, Math.min(periodo.saldo, direito - periodo.usados)) : 0;
      maximoDoAbono = Math.floor(direito / 3);
      const diasAuto = Math.max(0, saldo - abono);
      const dias = Math.max(0, lerInteiro(params.dias ?? "") ?? diasAuto);
      const pagamentoAuto = dataIso(new Date(new Date(`${inicio}T00:00:00.000Z`).getTime() - 2 * DIA));
      const textoDoPeriodo = (p: { inicio: string; fim: string; saldo: number }) => `${comoData(p.inicio)} a ${comoData(p.fim)} · saldo ${p.saldo} dias`;
      deduzidos = {
        dias: { automatico: String(diasAuto), valor: String(dias), texto: `${diasAuto} dias`, maximo: Math.max(1, saldo) },
        faltas: { automatico: String(faltasAuto), valor: String(faltas), texto: faltasAuto === 0 ? "Nenhuma" : `${faltasAuto} ${faltasAuto === 1 ? "falta" : "faltas"}` },
        periodo: {
          automatico: automatico?.inicio ?? "",
          valor: periodo?.inicio ?? "",
          texto: automatico ? textoDoPeriodo(automatico) : "",
          opcoes: comSaldo.map((p) => ({ value: p.inicio, label: textoDoPeriodo(p) })),
        },
        pagamento: { automatico: pagamentoAuto, valor: pagamentoAuto, texto: comoData(pagamentoAuto) },
      };
      const periodos = await periodosDaPessoa(tela.tenantId, pessoa);
      const blocoDosPeriodos = (
        <BlocoRecolhivel
          className="mt-4"
          titulo="Períodos aquisitivos"
          resumo={`${periodos.filter((p) => p.situacao === "A_GOZAR").length} a gozar${periodos.some((p) => p.situacao === "EM_DOBRO") ? " · em dobro" : ""}`}
        >
          {periodos.length === 0 ? (
            <VazioDeSecao>Sem data de admissão no cadastro: preencha para ver os períodos.</VazioDeSecao>
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={TH}>Período aquisitivo</th>
                    <th className={TH}>Conceder até</th>
                    <th className={TH_NUM}>Direito</th>
                    <th className={TH_NUM}>Usados</th>
                    <th className={TH_NUM}>Saldo</th>
                    <th className={TH_NUM}>1/3 pago</th>
                    <th className={TH}>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {periodos.map((p) => (
                    <tr key={p.inicio} className={TR}>
                      <td className={TD}>
                        {comoData(p.inicio)} a {comoData(p.fim)}
                      </td>
                      <td className={TD}>{comoData(p.concessivoFim)}</td>
                      <td className={TD_NUM}>{p.direito}</td>
                      <td className={TD_NUM}>{p.usados}</td>
                      <td className={TD_NUM}>{p.saldo}</td>
                      <td className={TD_NUM}>{restrito ? <span className="text-fg-muted">Restrito</span> : brl(p.tercoPago)}</td>
                      <td className={TD}>
                        <Selo tom={TOM_DO_PERIODO[p.situacao]}>{NOME_DA_SITUACAO_DO_PERIODO[p.situacao]}</Selo>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </BlocoRecolhivel>
      );
      if (!restrito && pessoa?.dp2Vinculo && inicio) {
        const competencia = inicio.slice(0, 7);
        const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(tela.tenantId));
        if (!tab.ok) {
          recibo = <Aviso tom="perigo">Faltam tabelas para {competencia}: {tab.faltam.join(", ")}.</Aviso>;
        } else {
          const media = await mediaDaPessoa(tela.tenantId, pessoa.id, competencia, "FERIAS");
          const c = calcularFerias({
            inicio: new Date(`${inicio}T00:00:00.000Z`),
            diasDeGozo: dias,
            diasDeAbono: abono,
            faltas,
            vinculo: vinculoDoMotor(pessoa.dp2Vinculo),
            mediaVariaveis: media.media,
            tabelas: tab.tabelas,
          });
          if (!c.ok) {
            recibo = <Aviso tom="perigo">{c.erro}</Aviso>;
          } else {
            podeGravar = comSaldo.length > 0;
            recibo = (
              <>
                <p className="text-ui text-fg-muted mb-3">
                  De {comoData(inicio)} a {formatCalendarDate(c.fim)} · pagar até {formatCalendarDate(c.pagamentoAte)} · FGTS {brl(c.fgts)}
                </p>
                {comSaldo.length === 0 && (
                  <Aviso tom="atencao" className="mb-3">
                    {periodosNoGozo.some((p) => p.situacao === "EM_DOBRO")
                      ? "Há período que passou do concessivo: as férias são devidas em dobro (CLT art. 137), e o DP ainda não calcula a dobra."
                      : "Nenhum período aquisitivo completo com saldo no início deste gozo."}
                  </Aviso>
                )}
                <Recibo linhas={c.linhas} proventos={c.proventos} descontos={c.descontos} liquido={c.liquido} alertas={c.alertas} />
                <BlocoRecolhivel className="mt-4" titulo="Como foi calculado" resumo={`${c.memoria.length + 1} passos`}>
                  <ul className="text-ui text-fg-muted space-y-0.5">
                    {c.memoria.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                    <li>Média: {media.memoria}</li>
                  </ul>
                </BlocoRecolhivel>
                {blocoDosPeriodos}
              </>
            );
          }
        }
      }
    }
    janela = (
      <JanelaDeFerias
        key="programar"
        acao={gravarFeriasAction}
        companyId={empresaId}
        endereco={programarHref()}
        fecharHref={fecharHref}
        gravadaHref={daAba("programadas")}
        pessoas={pessoas.map((p) => ({ value: p.id, label: p.name }))}
        pessoaId={pessoa?.id ?? ""}
        inicio={inicio ?? ""}
        abono={abono}
        maximoDoAbono={maximoDoAbono}
        deduzidos={deduzidos}
        podeGravar={podeGravar}
        recibo={recibo}
      />
    );
  }

  // ─── O recibo de férias gravadas, ao abrir a linha ───────────────────────
  const doRecibo = params.recibo ? todas.find((g) => g.id === params.recibo) : undefined;
  const reciboGravado = doRecibo && (
    <ModalDoDp2 titulo={`Férias de ${doRecibo.person.name}`} fecharHref={fecharHref}>
      <p className="text-ui text-fg-muted mb-3">
        Período aquisitivo {formatCalendarDate(doRecibo.aquisitivoInicio)} a {formatCalendarDate(doRecibo.aquisitivoFim)} · gozo de {formatCalendarDate(doRecibo.inicioGozo)} a {formatCalendarDate(fimDoGozo(doRecibo))} · {doRecibo.diasGozo} dias
        {doRecibo.diasAbono > 0 ? ` + ${doRecibo.diasAbono} de abono` : ""} · pago em {formatCalendarDate(doRecibo.dataPagamento)}
      </p>
      {restrito ? (
        <Aviso tom="neutro">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
        </Aviso>
      ) : (
        <ReciboGravado recibo={doRecibo.recibo} liquido={Number(doRecibo.liquido)} />
      )}
    </ModalDoDp2>
  );

  // ─── Acertar a data do pagamento (melhoria-866), pelo "⋯" da linha ──────
  const doAcerto = tela.podeAgir && params.acertar ? todas.find((g) => g.id === params.acertar) : undefined;
  const acerto = doAcerto && (
    <ModalDoDp2
      titulo="Acertar a data do pagamento"
      apoio={`Férias de ${doAcerto.person.name} · gozo em ${formatCalendarDate(doAcerto.inicioGozo)} · pago em ${formatCalendarDate(doAcerto.dataPagamento)}`}
      acao={acertarPagamentoDasFeriasAction}
      rotulo="Acertar a data"
      fecharHref={fecharHref}
    >
      <input type="hidden" name="feriasId" value={doAcerto.id} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <CampoForm label="Nova data do pagamento" htmlFor="acertoDataPagamento" required>
          <CampoData id="acertoDataPagamento" name="dataPagamento" defaultValue={dataIso(doAcerto.dataPagamento)} required />
        </CampoForm>
        <CampoForm label="Motivo" htmlFor="acertoMotivo" required>
          <Input id="acertoMotivo" name="motivo" placeholder="Ex.: pago no dia seguinte" required />
        </CampoForm>
      </div>
    </ModalDoDp2>
  );

  // ─── A lista ─────────────────────────────────────────────────────────────
  const abas = [
    { chave: "a-vencer", rotulo: "A vencer", href: daAba("a-vencer"), icone: <CalendarClock />, contagem: aVencer.length, dica: "Períodos aquisitivos vencidos com saldo, pelo prazo de conceder." },
    { chave: "programadas", rotulo: "Programadas", href: daAba("programadas"), icone: <CalendarRange />, contagem: programadas.length },
    { chave: "gozadas", rotulo: "Gozadas", href: daAba("gozadas"), icone: <CalendarCheck />, contagem: gozadas.length },
  ];
  const vazioDaBusca = <EmptyState icon={<Search />} title="Ninguém encontrado" description="Confira o nome ou limpe a busca." />;
  const linkDaPagina = (n: number) => `${daAba(aba)}${params.search ? `&search=${encodeURIComponent(params.search)}` : ""}&page=${n}`;

  let lista: React.ReactNode;
  let total = 0;
  if (aba === "a-vencer") {
    const linhas = aVencer.filter((l) => casa(l.pessoa.name));
    total = linhas.length;
    lista =
      linhas.length === 0 ? (
        termo ? vazioDaBusca : <EmptyState icon={<CalendarClock />} title="Nenhum período a vencer" description="Quem tem período aquisitivo completo com saldo aparece aqui, pelo prazo de conceder." />
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Período aquisitivo</th>
                <th className={TH_NUM}>Saldo</th>
                <th className={TH}>Conceder até</th>
                <th className={TH}>Prazo</th>
              </tr>
            </thead>
            <tbody>
              {fatia(linhas).map(({ pessoa: p, periodo: x }) => (
                <tr key={`${p.id}-${x.inicio}`} className={`${TR} relative`}>
                  <td className={TD}>
                    {podeProgramar ? (
                      <Link href={programarHref(p.id)} scroll={false} aria-label={`Programar as férias de ${p.name}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                        {p.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{p.name}</span>
                    )}
                  </td>
                  <td className={TD}>
                    {comoData(x.inicio)} a {comoData(x.fim)}
                  </td>
                  <td className={TD_NUM}>{x.saldo} dias</td>
                  <td className={TD}>{comoData(x.concessivoFim)}</td>
                  <td className={TD}>
                    <PrazoDaLinha situacao={situacaoDoPrazo(new Date(`${x.concessivoFim}T23:59:59.000Z`), hoje, DIAS_DE_ATENCAO)} rotulos={{ vencido: "Em dobro", longe: "A vencer" }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      );
  } else {
    const linhas = (aba === "programadas" ? programadas : gozadas).filter((g) => casa(g.person.name));
    total = linhas.length;
    lista =
      linhas.length === 0 ? (
        termo ? (
          vazioDaBusca
        ) : (
          <EmptyState
            icon={aba === "programadas" ? <CalendarRange /> : <CalendarCheck />}
            title={aba === "programadas" ? "Nenhuma férias programada" : "Nenhuma férias gozada"}
            description={aba === "programadas" ? "As férias gravadas com o gozo de hoje em diante aparecem aqui." : "As férias gravadas cujo gozo já terminou aparecem aqui."}
          />
        )
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Período aquisitivo</th>
                <th className={TH}>Gozo</th>
                <th className={TH_NUM}>Dias + abono</th>
                <th className={TH}>Pagamento</th>
                <th className={TH_NUM}>Líquido</th>
                {tela.podeAgir && <CabecalhoDeAcoes />}
              </tr>
            </thead>
            <tbody>
              {fatia(linhas).map((g) => (
                <tr key={g.id} className={`${TR} relative`}>
                  <td className={TD}>
                    <Link
                      href={`${fecharHref}&recibo=${g.id}`}
                      scroll={false}
                      aria-label={`Abrir o recibo das férias de ${g.person.name}`}
                      className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']"
                    >
                      {g.person.name}
                    </Link>
                  </td>
                  <td className={TD}>
                    {formatCalendarDate(g.aquisitivoInicio)} a {formatCalendarDate(g.aquisitivoFim)}
                  </td>
                  <td className={TD}>
                    {formatCalendarDate(g.inicioGozo)} a {formatCalendarDate(fimDoGozo(g))}
                  </td>
                  <td className={TD_NUM}>
                    {g.diasGozo}
                    {g.diasAbono > 0 ? ` + ${g.diasAbono}` : ""}
                  </td>
                  <td className={TD}>{formatCalendarDate(g.dataPagamento)}</td>
                  <td className={TD_NUM}>{restrito ? <span className="text-fg-muted">Restrito</span> : brl(Number(g.liquido))}</td>
                  {tela.podeAgir && (
                    <td className={TD}>
                      <MaisAcoesDaLinha
                        rotulo={`Mais ações das férias de ${g.person.name}`}
                        itens={[
                          { rotulo: "Acertar a data do pagamento", href: `${fecharHref}&acertar=${g.id}`, icone: "data" },
                          {
                            rotulo: "Excluir",
                            acao: excluirFeriasAction,
                            campos: { feriasId: g.id },
                            icone: "excluir",
                            perigo: true,
                            confirmar: { titulo: "Excluir estas férias?", texto: "O período aquisitivo volta a ter o saldo, e a folha dos meses do gozo precisa ser calculada de novo.", rotulo: "Excluir" },
                          },
                        ]}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      );
  }

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      {params.pessoa && <AvisoDaPessoaForaDaTela fora={foraDaTela} tela="ferias" personId={params.pessoa} />}
      {restrito && (
        <Aviso tom="neutro" className="mb-4">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]} A simulação e os valores das férias ficam de fora; os períodos e os dias aparecem.
        </Aviso>
      )}
      {pessoas.length === 0 && todas.length === 0 ? (
        <EmptyState
          icon={<CalendarClock />}
          title="Ninguém com contrato no DP"
          description="Crie o contrato dos colaboradores em Colaboradores para calcular as férias."
          action={<Button href="/dp/colaboradores">Ir para Colaboradores</Button>}
        />
      ) : (
        <>
          <AbasDeLink abas={abas} ativa={aba} aria-label="Situação das férias" />
          <CascoDaTabela
            contagem={aba === "a-vencer" ? contarItens(total, "período a vencer", "períodos a vencer") : contarItens(total, "férias", "férias")}
            busca={<DebouncedSearchInput placeholder="Buscar colaborador…" className="w-72 max-w-full" />}
          >
            {lista}
          </CascoDaTabela>
          <Pagination page={pagina} totalPages={Math.max(1, Math.ceil(total / POR_PAGINA))} buildHref={linkDaPagina} total={total} rotulo={aba === "a-vencer" ? "períodos" : "férias"} />
        </>
      )}
      {janela}
      {reciboGravado}
      {acerto}
    </PageContainer>
  );
}

/** O recibo como foi gravado (as linhas e a memória do dia em que se gravou). */
function ReciboGravado({ recibo, liquido }: { recibo: unknown; liquido: number }) {
  const r = (recibo ?? {}) as { linhas?: LinhaDeRecibo[]; memoria?: string[]; alertas?: string[] };
  const linhas = Array.isArray(r.linhas) ? r.linhas : [];
  if (linhas.length === 0) return <VazioDeSecao>O recibo destas férias não guardou as linhas.</VazioDeSecao>;
  const soma = (tipo: LinhaDeRecibo["tipo"]) => Math.round(linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0) * 100) / 100;
  return (
    <>
      <Recibo linhas={linhas} proventos={soma("PROVENTO")} descontos={soma("DESCONTO")} liquido={liquido} alertas={Array.isArray(r.alertas) ? r.alertas : []} />
      {Array.isArray(r.memoria) && r.memoria.length > 0 && (
        <BlocoRecolhivel className="mt-4" titulo="Como foi calculado" resumo={`${r.memoria.length} passos`}>
          <ul className="text-ui text-fg-muted space-y-0.5">
            {r.memoria.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </BlocoRecolhivel>
      )}
    </>
  );
}
