import Link from "next/link";
import { CalendarCheck, CalendarClock, CalendarPlus, CalendarRange, Plus, Search, Users } from "lucide-react";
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
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { Pagination } from "@/components/shared/Pagination";
import { PrazoDaLinha, situacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { DocumentosDoRegistro } from "@/components/dp2/DocumentosDoRegistro";
import { JanelaDoGrupo } from "@/components/dp2/JanelaDoGrupo";
import { MaisAcoesDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { NOME_DA_SITUACAO_DO_PERIODO, periodoSugerido, periodosAquisitivos, ultimoInicioSemDobra, type SituacaoDoPeriodo } from "@/lib/dp2/periodosDeFerias";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";
import { acertarPagamentoDasFeriasAction, excluirFeriasAction, gravarFeriasAction } from "../actions";
import { Recibo, type LinhaDeRecibo } from "@/components/dp2/Recibo";
import { formatCalendarDate } from "@/lib/format";
import { semVinculo } from "@/lib/dp2/categorias";
import { colaboradoresDaEmpresa, periodosDaPessoa } from "@/lib/dp2/servidor";
import { historicoDeFerias } from "@/lib/dp2/historicoAnteriorServidor";
import { comecaPertoDoDescanso } from "@/lib/dp2/ferias";
import { lerInteiro } from "@/lib/dp2/entrada";
import { abrirTelaDeEmpresaDoDp2, brl } from "@/lib/dp2/tela";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { JanelaDeFerias, type DeduzidosDasFerias } from "./JanelaDeFerias";
import { calcularFeriasDaPessoa, faltasNoPeriodo, previaDoGrupo } from "@/lib/dp2/feriasServidor";
import { avisosDasColetivas, lerTipoDoGrupo, recusaDoGrupo } from "@/lib/dp2/feriasEmGrupo";
import { limiteDoAviso } from "@/lib/dp2/feriasDocumentos";
import { excluirPlanoDeFeriasAction, gravarFeriasEmGrupoAction, guardarDocumentosDasFeriasAction, planejarFeriasAction } from "../acoes/ferias";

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
  decimo?: string;
  pagamento?: string;
  planejar?: string;
  grupo?: string;
  tipo?: string;
  departamento?: string;
  dataPagamento?: string;
  dataAviso?: string;
};

type Aba = "a-vencer" | "planejamento" | "programadas" | "gozadas";
const ABAS: Aba[] = ["a-vencer", "planejamento", "programadas", "gozadas"];
/** Os campos da janela das férias coletivas e em grupo que refazem a prévia. */
const PARAMETROS_DO_GRUPO = ["tipo", "inicio", "dias", "dataPagamento", "dataAviso", "departamento"] as const;
const POR_PAGINA = 30;
const DIA = 86_400_000;
/** A janela do "perto de vencer" do concessivo, a mesma dos Indicadores de férias. */
const DIAS_DE_ATENCAO = 60;

const TOM_DO_PERIODO: Record<SituacaoDoPeriodo, TomDoSelo> = { EM_AQUISICAO: "neutro", A_GOZAR: "atencao", EM_DOBRO: "perigo", QUITADO: "sucesso" };
const dataIso = (d: Date) => d.toISOString().slice(0, 10);
const comoData = (s: string) => formatCalendarDate(new Date(`${s}T00:00:00.000Z`));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** A busca pelo nome, sem acento nem caixa: a entrada não vira regex. */
const urlDoDocumento = (id: string, tipo: "AVISO" | "RECIBO") => `/api/dp2/ferias?id=${encodeURIComponent(id)}&tipo=${tipo}`;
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
 *
 * Desde 17/12/2026 (FUN-1276): o aviso e o recibo em PDF saem da linha e do
 * recibo aberto, a 1ª parcela do 13º pode ir junto, a aba "Planejamento" guarda
 * quando cada um deve sair, e "Coletivas e em grupo" grava vários de uma vez.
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
      dataAviso: true,
      coletiva: true,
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
  const historico = await historicoDeFerias(tela.tenantId, pessoas.map((p) => p.id));
  const dosPeriodos = pessoas
    .flatMap((p) =>
      p.admissionDate
        ? periodosAquisitivos(
            p.admissionDate,
            hoje,
            (doPeriodo.get(p.id) ?? []).map((g) => ({ aquisitivoInicio: dataIso(g.aquisitivoInicio), aquisitivoFim: dataIso(g.aquisitivoFim), diasGozo: g.diasGozo, diasAbono: g.diasAbono, faltas: g.faltas, terco: Number(g.terco), tercoAbono: Number(g.tercoAbono) })),
            p.dismissalDate,
            historico.get(p.id),
          )
            .filter((x) => x.situacao !== "QUITADO" && x.saldo > 0)
            .map((x) => ({ pessoa: p, periodo: x }))
        : [],
    )
    .sort((a, b) => (a.periodo.concessivoFim < b.periodo.concessivoFim ? -1 : 1));
  const aVencer = dosPeriodos.filter((l) => l.periodo.situacao !== "EM_AQUISICAO");
  const planos = await getPrisma().dp2PlanoDeFerias.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId } });
  const planoDe = (personId: string, inicio: string) => planos.find((x) => x.personId === personId && dataIso(x.aquisitivoInicio) === inicio);

  const termo = params.search?.trim() ? semAcento(params.search.trim()) : "";
  const casa = (nome: string) => !termo || semAcento(nome).includes(termo);
  const pagina = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const fatia = <T,>(lista: T[]) => lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const podeProgramar = tela.podeAgir && !restrito && pessoas.length > 0;
  const programarHref = (personId?: string) => `${raiz}${aba === "a-vencer" ? "" : `&aba=${aba}`}&programar=1${personId ? `&pessoa=${personId}` : ""}`;
  const grupoHref = `${raiz}${aba === "a-vencer" ? "" : `&aba=${aba}`}&grupo=1`;
  const cabecalho = (
    <PageHeader
      title="Férias"
      action={
        pessoas.length > 0 && !restrito && (tela.podeAgir || tela.semFolha) ? (
          tela.podeAgir ? (
            <div className="flex items-center gap-2">
              <Button href={grupoHref} scroll={false} variant="secondary">
                <Users size={14} aria-hidden="true" />
                Coletivas e em grupo
              </Button>
              <Button href={programarHref()} scroll={false}>
                <Plus size={14} aria-hidden="true" />
                Programar férias
              </Button>
            </div>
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
      const pagamento = ISO.test(params.pagamento ?? "") ? params.pagamento! : pagamentoAuto;
      // O aviso é de hoje; nas férias que já começaram, o Connect não sabe quando foi dado.
      const avisoAuto = hojeIso < inicio ? hojeIso : "";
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
        pagamento: { automatico: pagamentoAuto, valor: pagamento, texto: comoData(pagamentoAuto) },
        aviso: { automatico: avisoAuto, valor: avisoAuto, texto: avisoAuto ? comoData(avisoAuto) : "" },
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
        const r = await calcularFeriasDaPessoa(tela.tenantId, empresaId, pessoa, { inicio, dias, abono, faltas, dataPagamento: pagamento, comDecimo: params.decimo === "1" });
        if (!r.ok) {
          recibo = <Aviso tom="perigo">{r.erro}</Aviso>;
        } else {
          const c = r.calculo;
          const media = r.media;
          const fimDoGozoIso = dataIso(c.fim);
          const passaDoConcessivo = !!periodo && fimDoGozoIso > periodo.concessivoFim;
          podeGravar = comSaldo.length > 0 && !passaDoConcessivo;
          recibo = (
            <>
              <p className="text-ui text-fg-muted mb-3">
                De {comoData(inicio)} a {formatCalendarDate(c.fim)} · pagar até {formatCalendarDate(c.pagamentoAte)} · FGTS {brl(c.fgts)}
              </p>
              {passaDoConcessivo && (
                <Aviso tom="atencao" className="mb-3">
                  O gozo termina depois do fim do concessivo ({comoData(periodo!.concessivoFim)}): os dias que passam dele são devidos em dobro (CLT art. 137), e o DP ainda não calcula a dobra.
                </Aviso>
              )}
              {hojeIso > limiteDoAviso(inicio) && hojeIso < inicio && (
                <Aviso tom="atencao" className="mb-3">
                  Faltam menos de 30 dias para o início: o aviso de férias pede 30 dias de antecedência (CLT art. 135).
                </Aviso>
              )}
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
        comDecimo={params.decimo === "1"}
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
        {doRecibo.dataAviso ? ` · aviso de ${formatCalendarDate(doRecibo.dataAviso)}` : ""}
        {doRecibo.coletiva ? " · coletivas" : ""}
      </p>
      <div className="mb-4">
        <DocumentosDoRegistro
          documentos={[{ rotulo: "Aviso em PDF", url: urlDoDocumento(doRecibo.id, "AVISO") }, ...(restrito ? [] : [{ rotulo: "Recibo em PDF", url: urlDoDocumento(doRecibo.id, "RECIBO") }])]}
          guardar={tela.podeAgir && !restrito ? { acao: guardarDocumentosDasFeriasAction, campos: { feriasId: doRecibo.id } } : undefined}
        />
      </div>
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

  // ─── Planejar um período (FUN-1276) ──────────────────────────────────────
  const [pessoaDoPlano, inicioDoPlano] = (tela.podeAgir ? (params.planejar ?? "") : "").split("_");
  const doPlano = dosPeriodos.find((l) => l.pessoa.id === pessoaDoPlano && l.periodo.inicio === inicioDoPlano);
  const planoAberto = doPlano ? planoDe(doPlano.pessoa.id, doPlano.periodo.inicio) : undefined;
  const planejamento = doPlano && (
    <ModalDoDp2
      titulo={`Planejar as férias de ${doPlano.pessoa.name}`}
      apoio={`Período ${comoData(doPlano.periodo.inicio)} a ${comoData(doPlano.periodo.fim)} · saldo ${doPlano.periodo.saldo} dias · para não pagar em dobro, o saldo inteiro começa até ${comoData(ultimoInicioSemDobra(doPlano.periodo))}`}
      acao={planejarFeriasAction}
      rotulo="Salvar o plano"
      fecharHref={fecharHref}
    >
      <input type="hidden" name="companyId" value={empresaId} />
      <input type="hidden" name="personId" value={doPlano.pessoa.id} />
      <input type="hidden" name="aquisitivoInicio" value={doPlano.periodo.inicio} />
      <div className="grid items-start gap-4 sm:grid-cols-3">
        <CampoForm label="Início previsto" htmlFor="plano-inicio" required>
          <CampoData id="plano-inicio" name="inicioPrevisto" defaultValue={planoAberto ? dataIso(planoAberto.inicioPrevisto) : ""} required />
        </CampoForm>
        <CampoForm label="Dias de gozo" htmlFor="plano-dias" required>
          <CampoNumero id="plano-dias" name="dias" min={5} max={doPlano.periodo.saldo} suffix="dias" defaultValue={planoAberto?.dias ?? doPlano.periodo.saldo} required />
        </CampoForm>
        <CampoForm label="Abono" htmlFor="plano-abono" dica="Vender até 1/3 dos dias de direito. 0 é sem abono.">
          <CampoNumero id="plano-abono" name="abono" min={0} max={Math.floor(doPlano.periodo.direito / 3)} suffix="dias" defaultValue={planoAberto?.abono ?? 0} />
        </CampoForm>
        <CampoForm label="Observação" htmlFor="plano-observacao" className="sm:col-span-3">
          <Input id="plano-observacao" name="observacao" maxLength={300} defaultValue={planoAberto?.observacao ?? ""} placeholder="Ex.: combinar com a escala do setor" />
        </CampoForm>
      </div>
    </ModalDoDp2>
  );

  // ─── Coletivas e em grupo (FUN-1276) ─────────────────────────────────────
  let grupo: React.ReactNode = null;
  if (podeProgramar && params.grupo === "1") {
    const tipo = lerTipoDoGrupo(params.tipo);
    const pedido = {
      tipo,
      inicio: params.inicio ?? "",
      dias: lerInteiro(params.dias ?? "") ?? 0,
      dataPagamento: ISO.test(params.dataPagamento ?? "") ? params.dataPagamento! : "",
    };
    const departamentos = [...new Set(pessoas.map((p) => p.dp2Vinculo?.departamento).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const departamento = params.departamento ?? "";
    const pediuPrevia = params.tipo !== undefined;
    const barrado = pediuPrevia ? (recusaDoGrupo(pedido) ?? (pedido.dataPagamento ? null : "Informe a data do pagamento.")) : null;
    const doGrupo = departamento ? pessoas.filter((p) => p.dp2Vinculo?.departamento === departamento) : pessoas;
    const previa = pediuPrevia && !barrado ? await previaDoGrupo(tela.tenantId, empresaId, doGrupo, pedido) : null;
    const aptos = previa?.filter((l) => l.linha) ?? [];
    const iniciosNoAno = todas.filter((g) => g.coletiva && dataIso(g.inicioGozo).slice(0, 4) === pedido.inicio.slice(0, 4)).map((g) => dataIso(g.inicioGozo));
    const avisosDoGrupo = previa
      ? [
          ...(tipo === "COLETIVAS" ? avisosDasColetivas({ inicio: pedido.inicio, hoje: hojeIso, iniciosNoAno }) : []),
          ...(comecaPertoDoDescanso(new Date(`${pedido.inicio}T00:00:00.000Z`)) ? ["O início cai nos dois dias antes de feriado ou do descanso semanal, o que a CLT não permite (art. 134, § 3º)."] : []),
          ...(hojeIso > limiteDoAviso(pedido.inicio) ? ["Faltam menos de 30 dias para o início: o aviso individual pede 30 dias de antecedência (CLT art. 135)."] : []),
        ]
      : [];
    grupo = (
      <JanelaDoGrupo
        key="grupo"
        titulo="Férias coletivas e em grupo"
        acao={gravarFeriasEmGrupoAction}
        companyId={empresaId}
        endereco={grupoHref}
        fecharHref={fecharHref}
        gravadaHref={daAba("programadas")}
        parametros={PARAMETROS_DO_GRUPO}
        previaDe={previa ? PARAMETROS_DO_GRUPO.map((p) => params[p] ?? "") : null}
        rotulo="Gravar as férias"
        podeGravar={aptos.length > 0}
        previa={
          barrado ? (
            <Aviso tom="perigo">{barrado}</Aviso>
          ) : !previa ? (
            <VazioDeSecao>Preencha as datas e veja a prévia: os dias e o líquido de cada um, e quem fica de fora.</VazioDeSecao>
          ) : (
            <>
              {avisosDoGrupo.length > 0 && (
                <Aviso tom="atencao" className="mb-4">
                  <ul className="list-disc pl-4">
                    {avisosDoGrupo.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </Aviso>
              )}
              <TabelaPadrao key={PARAMETROS_DO_GRUPO.map((p) => params[p] ?? "").join("|")}>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={TH}>Colaborador</th>
                      <th className={TH}>Período aquisitivo</th>
                      <th className={TH_NUM}>Dias</th>
                      <th className={TH_NUM}>Saldo depois</th>
                      <th className={TH_NUM}>Líquido</th>
                      <th className={TH}>Observação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.map((l) => (
                      <tr key={l.personId} className={TR}>
                        <td className={TD}>
                          <Checkbox id={`grupo-${l.personId}`} name="pessoas" value={l.personId} defaultChecked={!!l.linha && tipo === "COLETIVAS"} disabled={!l.linha} label={l.nome} />
                        </td>
                        <td className={TD}>{l.linha ? `${comoData(l.linha.aquisitivoInicio)} a ${comoData(l.linha.aquisitivoFim)}` : "—"}</td>
                        <td className={TD_NUM}>{l.linha?.dias ?? "—"}</td>
                        <td className={TD_NUM}>{l.linha?.saldoDepois ?? "—"}</td>
                        <td className={TD_NUM}>{l.liquido === null ? "—" : brl(l.liquido)}</td>
                        <td className={`${TD} text-helper text-fg-muted max-w-md`}>
                          {l.motivo ??
                            [
                              l.linha?.aviso ?? null,
                              l.linha?.proporcional ? "Menos de 12 meses: férias proporcionais, e o período aquisitivo recomeça no início do gozo (CLT art. 140)." : null,
                              l.linha && l.linha.diasComoSalario > 0 ? `${l.linha.diasComoSalario} dia(s) parado(s) além do direito: a folha paga como salário.` : null,
                            ]
                              .filter(Boolean)
                              .join(" ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
              <div className="mt-4">
                <Checkbox id="grupo-guardar" name="guardar" defaultChecked label="Guardar o aviso e o recibo de cada um nos Arquivos" helper="Em Arquivos › Departamento Pessoal da empresa." />
              </div>
            </>
          )
        }
      >
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <CampoForm label="Tipo" htmlFor="grupo-tipo" dica="Coletivas: a empresa ou um setor para junto (CLT art. 139). Em grupo: férias individuais com a mesma data.">
            <Select id="grupo-tipo" name="tipo" defaultValue={tipo}>
              <option value="COLETIVAS">Férias coletivas</option>
              <option value="GRUPO">Férias individuais em grupo</option>
            </Select>
          </CampoForm>
          <CampoForm label="Início do gozo" htmlFor="grupo-inicio" required>
            <CampoData id="grupo-inicio" name="inicio" defaultValue={pedido.inicio} required />
          </CampoForm>
          <CampoForm label="Dias" htmlFor="grupo-dias" required dica="Quem tem menos saldo goza só o saldo. As coletivas têm no mínimo 10 dias.">
            <CampoNumero id="grupo-dias" name="dias" min={5} max={30} suffix="dias" defaultValue={params.dias ?? "10"} required />
          </CampoForm>
          <CampoForm label="Data do pagamento" htmlFor="grupo-pagamento" required dica="Até 2 dias antes do início do gozo (CLT art. 145).">
            <CampoData id="grupo-pagamento" name="dataPagamento" defaultValue={pedido.dataPagamento} required />
          </CampoForm>
          <CampoForm label="Data do aviso" htmlFor="grupo-aviso" dica="Sai no aviso de cada um. Em branco, hoje.">
            <CampoData id="grupo-aviso" name="dataAviso" defaultValue={ISO.test(params.dataAviso ?? "") ? params.dataAviso! : ""} />
          </CampoForm>
          <CampoForm label="Departamento" htmlFor="grupo-departamento">
            <Select id="grupo-departamento" name="departamento" defaultValue={departamento} disabled={departamentos.length === 0}>
              <option value="">{departamentos.length === 0 ? "Cadastre no contrato, em Colaboradores" : "Todos"}</option>
              {departamentos.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </CampoForm>
        </div>
      </JanelaDoGrupo>
    );
  }

  // ─── A lista ─────────────────────────────────────────────────────────────
  const abas = [
    { chave: "a-vencer", rotulo: "A vencer", href: daAba("a-vencer"), icone: <CalendarClock />, contagem: aVencer.length, dica: "Períodos aquisitivos vencidos com saldo, pelo prazo de conceder." },
    { chave: "planejamento", rotulo: "Planejamento", href: daAba("planejamento"), icone: <CalendarPlus />, contagem: planos.length, dica: "Quando cada um deve sair, com o último dia para começar sem pagar em dobro. Não calcula nem lança na folha." },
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
  } else if (aba === "planejamento") {
    const linhas = dosPeriodos.filter((l) => casa(l.pessoa.name));
    total = linhas.length;
    lista =
      linhas.length === 0 ? (
        termo ? vazioDaBusca : <EmptyState icon={<CalendarPlus />} title="Nenhum período com saldo" description="Quem tem data de admissão e saldo de férias aparece aqui para planejar a saída." />
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Período aquisitivo</th>
                <th className={TH_NUM}>Saldo</th>
                <th className={TH}>Começar até</th>
                <th className={TH}>Previsto</th>
                <th className={TH}>Risco de dobra</th>
                {tela.podeAgir && <CabecalhoDeAcoes />}
              </tr>
            </thead>
            <tbody>
              {fatia(linhas).map(({ pessoa: p, periodo: x }) => {
                const plano = planoDe(p.id, x.inicio);
                const limite = ultimoInicioSemDobra(x);
                const fimPrevisto = plano ? dataIso(new Date(plano.inicioPrevisto.getTime() + (plano.dias - 1) * DIA)) : null;
                const risco: { texto: string; tom: TomDoSelo } | null =
                  x.situacao === "EM_DOBRO"
                    ? { texto: "Já em dobro", tom: "perigo" }
                    : fimPrevisto && fimPrevisto > x.concessivoFim
                      ? { texto: "O plano passa do prazo", tom: "perigo" }
                      : plano && x.situacao !== "EM_AQUISICAO" && dataIso(plano.inicioPrevisto) < hojeIso
                        ? { texto: "Plano vencido, sem férias gravadas", tom: "atencao" }
                        : !plano && limite <= dataIso(new Date(hoje.getTime() + DIAS_DE_ATENCAO * DIA))
                          ? { texto: "Perto do prazo, sem plano", tom: "atencao" }
                          : null;
                return (
                  <tr key={`${p.id}-${x.inicio}`} className={`${TR} relative`}>
                    <td className={TD}>
                      {tela.podeAgir ? (
                        <Link href={`${fecharHref}&planejar=${p.id}_${x.inicio}`} scroll={false} aria-label={`Planejar as férias de ${p.name}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                          {p.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{p.name}</span>
                      )}
                    </td>
                    <td className={TD}>
                      {comoData(x.inicio)} a {comoData(x.fim)}
                      {x.situacao === "EM_AQUISICAO" && <span className="text-fg-muted"> (em aquisição)</span>}
                    </td>
                    <td className={TD_NUM}>{x.saldo} dias</td>
                    <td className={TD}>{comoData(limite)}</td>
                    <td className={TD}>
                      {plano ? (
                        <>
                          {formatCalendarDate(plano.inicioPrevisto)} · {plano.dias} dias{plano.abono > 0 ? ` + ${plano.abono} de abono` : ""}
                        </>
                      ) : (
                        <span className="text-fg-muted">Sem plano</span>
                      )}
                    </td>
                    <td className={TD}>{risco ? <Selo tom={risco.tom}>{risco.texto}</Selo> : <span className="text-fg-muted">Dentro do prazo</span>}</td>
                    {tela.podeAgir && (
                      <td className={TD}>
                        <MaisAcoesDaLinha
                          rotulo={`Mais ações do período de ${p.name}`}
                          itens={[
                            ...(podeProgramar && x.situacao === "A_GOZAR"
                              ? [{ rotulo: "Programar férias", href: `${programarHref(p.id)}${plano ? `&inicio=${dataIso(plano.inicioPrevisto)}&dias=${plano.dias}&abono=${plano.abono}&aquisitivo=${x.inicio}` : ""}`, icone: "data" as const }]
                              : []),
                            ...(plano ? [{ rotulo: "Excluir o plano", acao: excluirPlanoDeFeriasAction, campos: { planoId: plano.id }, icone: "excluir" as const, perigo: true }] : []),
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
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
                          { rotulo: "Baixar o aviso", baixar: urlDoDocumento(g.id, "AVISO") },
                          ...(restrito
                            ? []
                            : [
                                { rotulo: "Baixar o recibo", baixar: urlDoDocumento(g.id, "RECIBO") },
                                { rotulo: "Guardar nos Arquivos", acao: guardarDocumentosDasFeriasAction, campos: { feriasId: g.id }, icone: "guardar" as const },
                              ]),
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
            contagem={aba === "a-vencer" ? contarItens(total, "período a vencer", "períodos a vencer") : aba === "planejamento" ? contarItens(total, "período com saldo", "períodos com saldo") : contarItens(total, "férias", "férias")}
            busca={<DebouncedSearchInput placeholder="Buscar colaborador…" className="w-72 max-w-full" />}
          >
            {lista}
          </CascoDaTabela>
          <Pagination page={pagina} totalPages={Math.max(1, Math.ceil(total / POR_PAGINA))} buildHref={linkDaPagina} total={total} rotulo={aba === "a-vencer" || aba === "planejamento" ? "períodos" : "férias"} />
        </>
      )}
      {janela}
      {grupo}
      {planejamento}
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
