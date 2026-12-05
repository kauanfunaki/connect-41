import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { EtiquetaDaCor } from "@/components/kanban/CapaDoCartao";
import { corDaCapa } from "@/lib/kanban/capa";
import { Button } from "@/components/ui/Button";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { getAuthContext, canViewSector, podeExcluir } from "@/lib/auth/context";
import { SquareKanban } from "lucide-react";
import { cartaoDoProcesso } from "@/lib/kanban/cartaoDoProcessoServidor";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { formatInstantDate } from "@/lib/format";
import { feriadosDoTenant } from "@/lib/societario/fila";
import {
  etapasLiberadas,
  situacaoDoProcesso,
  prazoDoProcesso,
  totalDeVoltas,
  diasUteisEntre,
} from "@/lib/societario/processo";
import { DESCRICAO_DO_ENVIO, etapaDeEnvioAoCliente } from "@/lib/societario/envioAoCliente";
import { ROTINAS_DO_SISTEMA } from "@/lib/auditoria/rotinas";
import { saoPauloParts } from "@/lib/agenda";
import { rastroDoDia, seloDaOrigem } from "@/lib/horas/regras";
import { ResumoDoProcesso } from "@/components/societario/ResumoDoProcesso";
import { ConversaEmPainel } from "@/components/societario/ConversaEmPainel";
import { SITUACAO_LABEL, SITUACAO_VARIANTE } from "@/components/societario/ProcessosFila";
import { SituacaoDoProcesso } from "@/components/societario/SituacaoDoProcesso";
import { RoteiroDoProcesso, type EtapaNaTela } from "@/components/societario/RoteiroDoProcesso";
import { TaxasDoProcesso } from "@/components/societario/TaxasDoProcesso";
import { taxasDoProcesso } from "@/lib/societario/licencas-data";
import {
  concluirEtapa,
  dispensarEtapa,
  protocolar,
  deferirProtocolo,
  registrarExigencia,
  resolverExigencia,
  mudarSituacaoDoProcesso,
  alternarItemDoChecklist,
} from "../actions";
import { EditarDadosDoProcesso } from "@/components/societario/EditarDadosDoProcesso";
import { getSectorUsers } from "@/lib/sectorUsers";
import { nivelDoProcesso } from "@/lib/societario/prioridade";
import { Prioridade } from "@/components/ui/Prioridade";
import { prazoCombinado } from "@/lib/societario/dados-do-processo";
import { campoDaData } from "@/lib/societario/datas";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { ConversaDaPendencia } from "@/components/pendencias/ConversaDaPendencia";
import { ResponderPendencia } from "@/components/pendencias/ResponderPendencia";
import { DocumentosDoProcesso } from "@/components/societario/DocumentosDoProcesso";
import { conversaDoProcesso } from "@/lib/societario/conversa";
import { enviarMensagemNoProcesso, adicionarDocumentosAoProcesso } from "../conversa-actions";
import { CampoGuardarNosArquivos } from "@/components/arquivos/CampoGuardarNosArquivos";
import { destinosDaEmpresa } from "@/lib/drive/servidor";
import { aplicarAviso, descartarAviso } from "../avisos-actions";
import { AvisosDaJunta } from "@/components/societario/AvisosDaJunta";
import { avisosPendentes } from "@/lib/societario/avisos";
import { HorasDoProcesso } from "@/components/societario/HorasDoProcesso";
import { ObservacoesDoProcesso } from "@/components/societario/ObservacoesDoProcesso";
import { apagarHorasDoProcesso, editarHorasDoProcesso, iniciarCronometroDoProcesso, lancarHorasNoProcesso, pararCronometroDoProcesso } from "../horas-actions";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { enderecoDe, idCurto } from "@/lib/enderecoCurto";
import { podeNoModulo } from "@/lib/auth/modulo";
import { RegistroNaJunta } from "@/components/societario/RegistroNaJunta";
import { TIPOS_COM_REGISTRO_NA_JUNTA } from "@/lib/societario/quadro";
import { GerarDocumentoDoProcesso } from "@/components/societario/GerarDocumentoDoProcesso";
import { paraGerarNoProcesso } from "@/lib/societario/modelos/servidor";

// `SECTOR` é o setor de origem, usado só como padrão: acesso e equipe seguem o
// setor que opera o módulo neste tenant — ver `setorDoModulo`.
const SECTOR = "societario";
const MODULE = "societario_processos";

export const dynamic = "force-dynamic";

export default async function ProcessoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getAuthContext();
  // Abre para quem vê: a Diretoria lê o processo (02/12/2026, FUN-962). Os
  // botões e os formulários pedem "agir" (`agePorModulo`, abaixo), e as actions
  // conferem de novo.
  if (!ctx.tenantId || !canViewSector(ctx, (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();

  // O endereço curto (10/11/2026, pedido do Kauan): /processos/processo-12. O
  // do uuid passa para ele, com a query (a âncora `#…` o navegador mantém).
  const { id, number: numeroDoProcesso } = await abrirPeloEndereco("processo", ctx.tenantId, (await params).id, await searchParams);
  const prisma = getPrisma();

  // O tenant entra no `where`, não numa conferência depois de buscar: buscar
  // primeiro e conferir depois já teria trazido o dado para a memória.
  const processo = await prisma.process.findFirst({
    where: { id, tenantId: ctx.tenantId },
    select: {
      id: true,
      startedAt: true,
      concludedAt: true,
      status: true,
      statusReason: true,
      statusChangedAt: true,
      notes: true,
      title: true,
      priority: true,
      dueAt: true,
      ownerUserId: true,
      activeTimerUserId: true,
      activeTimerStartedAt: true,
      company: { select: { id: true, number: true, name: true, displayName: true, nire: true, juntaRegistradoEm: true } },
      owner: { select: { id: true, name: true } },
      type: {
        select: { name: true, code: true, color: true, expectedDaysMin: true, expectedDaysMax: true, variableFlow: true },
      },
      template: {
        select: {
          version: true,
          steps: {
            select: {
              id: true,
              position: true,
              label: true,
              description: true,
              parallelGroup: true,
              optional: true,
              expectedActor: true,
              organId: true,
              organ: { select: { name: true } },
            },
            orderBy: { position: "asc" },
          },
        },
      },
      steps: {
        select: {
          id: true,
          templateStepId: true,
          status: true,
          startedAt: true,
          doneAt: true,
          actor: true,
          automationRef: true,
          executedBy: { select: { name: true } },
          items: {
            select: {
              id: true,
              done: true,
              templateItem: { select: { label: true, required: true, position: true } },
            },
          },
        },
      },
      protocols: {
        select: {
          id: true,
          stepId: true,
          organId: true,
          attempt: true,
          number: true,
          submittedAt: true,
          outcome: true,
          lastCheckedAt: true,
          checkError: true,
          resolvedByActor: true,
          organ: { select: { name: true } },
          requirements: {
            select: { id: true, description: true, raisedAt: true, dueAt: true, resolvedAt: true },
            orderBy: { raisedAt: "asc" },
          },
        },
        orderBy: [{ attempt: "asc" }],
      },
    },
  });
  if (!processo) notFound();

  // O cartão do processo nos Quadros (27/11/2026, funcionalidade-844): o "Ver
  // no quadro" abre a lista com o cartão por cima — só para quem vê o setor dela.
  const cartao = await cartaoDoProcesso(ctx.tenantId, processo.id);
  const verNoQuadro = cartao && canViewSector(ctx, cartao.sectorCode) ? cartao.href : null;

  const feriados = await feriadosDoTenant(ctx.tenantId);
  const situacao = situacaoDoProcesso(processo.protocols, processo.concludedAt !== null, processo.status);
  const encerradoSemConclusao = processo.status === "CANCELADO" || processo.status === "INDEFERIDO";
  const prazo = prazoDoProcesso(processo.type, processo, new Date(), feriados);
  const voltas = totalDeVoltas(processo.protocols);

  const liberadas = new Set(
    etapasLiberadas(
      processo.template.steps.map((s) => ({
        templateStepId: s.id,
        position: s.position,
        parallelGroup: s.parallelGroup,
        optional: s.optional,
      })),
      processo.steps.map((s) => ({ templateStepId: s.templateStepId, status: s.status }))
    )
  );

  const instanciaPorTemplate = new Map(processo.steps.map((s) => [s.templateStepId, s]));
  // A etapa que o robô fecha avisando o cliente (09/11/2026): sem descrição
  // própria no roteiro, a tela diz à equipe o que vai acontecer com ela.
  const etapaDoEnvio = etapaDeEnvioAoCliente(
    processo.template.steps.map((s) => ({
      templateStepId: s.id,
      position: s.position,
      label: s.label,
      expectedActor: s.expectedActor,
      organId: s.organId,
    }))
  );
  const hoje = new Date();
  const chaveDoDia = (d: Date) => saoPauloParts(d).dateKey;

  const etapas: EtapaNaTela[] = processo.template.steps.map((passo) => {
    const instancia = instanciaPorTemplate.get(passo.id);
    return {
      id: instancia?.id ?? "",
      posicao: passo.position,
      rotulo: passo.label,
      descricao: passo.description ?? (passo.id === etapaDoEnvio ? DESCRICAO_DO_ENVIO : null),
      grupoParalelo: passo.parallelGroup,
      opcional: passo.optional,
      orgaoNome: passo.organ?.name ?? null,
      executorEsperado: passo.expectedActor,
      status: instancia?.status ?? "PENDENTE",
      liberada: liberadas.has(passo.id),
      encerradaEm: instancia?.doneAt ?? null,
      // Quanto a etapa levou (feita) ou leva até hoje (em andamento), em dias
      // úteis como o prazo do processo. Sem início gravado, não se inventa.
      diasUteis: instancia?.startedAt
        ? diasUteisEntre(chaveDoDia(instancia.startedAt), chaveDoDia(instancia.doneAt ?? hoje), feriados)
        : null,
      // Concluída pelo robô do envio ao cliente (09/11/2026): o nome da rotina,
      // o mesmo da Auditoria. Pelo `automationRef`, e não só pelo `actor`: uma
      // etapa que o robô protocolou e uma pessoa deferiu também fica com ROBO.
      executadaPor:
        instancia?.executedBy?.name ??
        (instancia?.actor === "ROBO" && instancia.automationRef ? ROTINAS_DO_SISTEMA.roboDoSocietario : null),
      itens: (instancia?.items ?? [])
        .slice()
        .sort((a, b) => a.templateItem.position - b.templateItem.position)
        .map((i) => ({
          id: i.id,
          rotulo: i.templateItem.label,
          obrigatorio: i.templateItem.required,
          feito: i.done,
        })),
      protocolos: processo.protocols
        .filter((p) => p.stepId === instancia?.id)
        .map((p) => ({
          id: p.id,
          orgaoNome: p.organ.name,
          tentativa: p.attempt,
          numero: p.number,
          enviadoEm: p.submittedAt,
          desfecho: p.outcome,
          verificadoEm: p.lastCheckedAt,
          erroDaVerificacao: p.checkError,
          porRobo: p.resolvedByActor === "ROBO",
          exigencias: p.requirements.map((r) => ({
            id: r.id,
            descricao: r.description,
            abertaEm: r.raisedAt,
            prazoAte: r.dueAt,
            resolvidaEm: r.resolvedAt,
          })),
        })),
    };
  });

  const empresaNome = nomeExibicao(processo.company);

  const [horas, donoDoCronometro, totalDeMinutos] = await Promise.all([
    prisma.timeEntry.findMany({
      where: { tenantId: ctx.tenantId, processId: processo.id },
      orderBy: [{ loggedOn: "desc" }, { createdAt: "desc" }],
      take: 50,
      select: { id: true, minutes: true, note: true, loggedOn: true, userId: true, source: true, editedAt: true, user: { select: { name: true } } },
    }),
    processo.activeTimerUserId
      ? prisma.user.findUnique({ where: { id: processo.activeTimerUserId }, select: { name: true } }).then((u) => u?.name ?? null)
      : Promise.resolve(null),
    prisma.timeEntry
      .aggregate({ where: { tenantId: ctx.tenantId, processId: processo.id }, _sum: { minutes: true } })
      .then((r) => r._sum.minutes ?? 0),
  ]);

  // O rastro do dia de cada lançamento (04/11/2026, lote D): quantas ações a
  // pessoa registrou neste processo naquele dia — etapas, protocolos,
  // exigências, mensagens, documentos. Fica ao lado da hora, sem a substituir.
  const chaveDoRastro = (userId: string, d: Date) => `${userId}|${saoPauloParts(d).dateKey}`;
  const acoesPorDia = new Map<string, number>();
  if (horas.length > 0) {
    const maisAntigo = horas.reduce((m, h) => (h.loggedOn < m ? h.loggedOn : m), horas[0].loggedOn);
    const acoes = await prisma.auditLog.findMany({
      where: {
        tenantId: ctx.tenantId,
        entityType: "Process",
        entityId: processo.id,
        userId: { in: [...new Set(horas.map((h) => h.userId))] },
        createdAt: { gte: new Date(maisAntigo.getTime() - 24 * 60 * 60 * 1000) },
      },
      select: { userId: true, createdAt: true },
      take: 5000,
    });
    for (const a of acoes) {
      if (!a.userId) continue;
      const k = chaveDoRastro(a.userId, a.createdAt);
      acoesPorDia.set(k, (acoesPorDia.get(k) ?? 0) + 1);
    }
  }

  // O registro na Junta (27/11/2026, melhoria-892): só nos tipos que terminam nela.
  const temRegistroNaJunta = TIPOS_COM_REGISTRO_NA_JUNTA.has(processo.type.code);
  const [{ taxas, custo }, conversa, avisos, destinos, quadrosDoProcesso, sociosNaSociedade, paraGerar, gereModelos, agePorModulo] = await Promise.all([
    taxasDoProcesso(ctx.tenantId, processo.id),
    conversaDoProcesso({ tenantId: ctx.tenantId, companyIds: null }, processo.id),
    avisosPendentes(ctx.tenantId, processo.id),
    destinosDaEmpresa(ctx, processo.company.id),
    temRegistroNaJunta ? getPrisma().companyQuadroSocietario.count({ where: { tenantId: ctx.tenantId, processId: processo.id } }) : 0,
    temRegistroNaJunta ? getPrisma().companyPartner.count({ where: { tenantId: ctx.tenantId, companyId: processo.company.id, exitDate: null } }) : 0,
    // Os modelos de documento (27/11/2026, funcionalidade-891).
    paraGerarNoProcesso(ctx.tenantId, processo.id),
    podeNoModulo(ctx, MODULE, "gerir"),
    podeNoModulo(ctx, MODULE, "agir"),
  ]);

  // O responsável atual entra na lista mesmo que tenha saído do setor — senão o
  // formulário de editar mostraria "sem responsável" e salvaria isso sem querer.
  const equipe = await getSectorUsers(ctx.tenantId, (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR);
  const responsaveis =
    processo.owner && !equipe.some((u) => u.id === processo.owner!.id) ? [...equipe, processo.owner] : equipe;
  const combinado = processo.dueAt ? prazoCombinado(processo.dueAt, new Date()) : null;

  const exigenciasComPrazo = processo.protocols
    .flatMap((p) => p.requirements.filter((r) => r.resolvedAt === null && r.dueAt).map((r) => ({ quando: r.dueAt!, onde: p.organ.name })))
    .sort((a, b) => a.quando.getTime() - b.quando.getTime());
  const proximoPrazo =
    exigenciasComPrazo[0] ??
    (processo.dueAt && processo.concludedAt === null ? { quando: processo.dueAt, onde: "combinado com o cliente" } : null);

  const ultimaMensagem = conversa?.mensagens.at(-1);
  const qtdMensagens = conversa?.mensagens.length ?? 0;
  const resumoDaConversa =
    qtdMensagens === 0
      ? "Nenhuma mensagem ainda. O cliente vê no portal o que for escrito e é avisado por e-mail."
      : [
          `${qtdMensagens}${conversa?.limitada ? "+" : ""} ${qtdMensagens === 1 ? "mensagem" : "mensagens"}`,
          ultimaMensagem &&
            `última ${ultimaMensagem.lado === "CLIENTE" ? "do cliente" : "da equipe"} em ${formatInstantDate(ultimaMensagem.criadaEm)}`,
          conversa && conversa.documentos.length > 0 &&
            `${conversa.documentos.length} ${conversa.documentos.length === 1 ? "documento" : "documentos"}`,
        ]
          .filter(Boolean)
          .join(" · ");

  const corDoTipo = corDaCapa(processo.type.color);

  return (
    <PageContainer>
      {/* Trilha no lugar do "Voltar" (padrão aceito em 08/10/2026): o processo
          tem pai fixo — a fila e, dentro dela, a visão societária da empresa. */}
      <Breadcrumb
        items={[
          { label: "Processos", href: "/processos" },
          { label: empresaNome, href: `/processos/empresas/${processo.company.id}`, truncate: true },
          { label: processo.type.name },
        ]}
      />

      {/* Título do processo como subtítulo do cabeçalho e "Editar dados" no
          `action`: o PageHeader dentro de uma coluna própria deixava o título
          do processo 28px abaixo do nome (a margem do cabeçalho) e o botão
          alinhado ao traço do setor, não ao título. */}
      <PageHeader
        title={`${processo.type.name} — ${empresaNome}`}
        subtitle={[idCurto("processo", numeroDoProcesso), processo.title].filter(Boolean).join(" · ")}
        action={
          // Os atalhos e o "Editar dados" numa fileira só, à direita (pente fino
          // de 05/12/2026, BUG-1078): os atalhos iam no fim da linha dos dados
          // e desciam para outra linha, longe do "Editar dados". Com o
          // `flex-wrap`, a fileira quebra no celular.
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Revisão de 05/10: botão não é link — os dois atalhos eram texto azul. */}
            <Button href={`/processos/empresas/${processo.company.id}`} variant="secondary" size="sm">
              Visão societária
            </Button>
            <Button href={enderecoDe("empresa", processo.company)} variant="secondary" size="sm">
              Abrir empresa
            </Button>
            {verNoQuadro && (
              <Button href={verNoQuadro} variant="secondary" size="sm">
                <SquareKanban size={14} aria-hidden /> Ver no quadro
              </Button>
            )}
            {agePorModulo && (
              <EditarDadosDoProcesso
                processoId={processo.id}
                responsaveis={responsaveis}
                valores={{
                  titulo: processo.title ?? "",
                  responsavelId: processo.ownerUserId ?? "",
                  prioridade: processo.priority,
                  prazoCombinado: campoDaData(processo.dueAt),
                }}
              />
            )}
          </div>
        }
        meta={
          <>
          {/* A cor do tipo, a mesma da faixa no kanban (27/11/2026,
              funcionalidade-845), com o nome do tipo escrito. */}
          {corDoTipo && <EtiquetaDaCor cor={corDoTipo}>{processo.type.name}</EtiquetaDaCor>}
          {/* Situação em Selo: é a situação da ficha (regra de 02/10 no
              Selo; auditoria de 07/10/2026). */}
          {encerradoSemConclusao ? (
            <Selo tom="neutro">{processo.status === "CANCELADO" ? "Cancelado" : "Indeferido"}</Selo>
          ) : (
            <Selo tom={tomDaVariante(SITUACAO_VARIANTE[situacao])}>{SITUACAO_LABEL[situacao]}</Selo>
          )}

          {prazo.situacao === "sem_previsao" ? (
            <span>
              <span className="tabular-nums">{prazo.dias}</span> dias úteis · fluxo variável, sem
              previsão
            </span>
          ) : (
            <span className={prazo.situacao === "estourado" ? "text-danger font-medium" : undefined}>
              <span className="tabular-nums">{prazo.dias}</span> de{" "}
              <span className="tabular-nums">
                {prazo.previstoMin !== null && prazo.previstoMin !== prazo.previstoMax
                  ? `${prazo.previstoMin}–${prazo.previstoMax}`
                  : prazo.previstoMax}
              </span>{" "}
              dias úteis
              {prazo.situacao === "estourado" && " · estourado"}
            </span>
          )}

          {/* A volta é o número que explica o prazo. Sem exigência, some. */}
          {voltas > 0 && (
            <span className="text-danger">
              {voltas} {voltas === 1 ? "volta de exigência" : "voltas de exigência"}
            </span>
          )}

          {/* A prioridade na bandeira, fora do Selo (MEL-1067, 04/12/2026);
              a Média (o NORMAL gravado) não aparece no cabeçalho. */}
          {processo.priority !== "NORMAL" && <Prioridade nivel={nivelDoProcesso(processo.priority)} />}

          {combinado && processo.dueAt && (
            <span
              className={
                combinado.situacao === "vencido" || combinado.situacao === "hoje"
                  ? "text-danger font-medium"
                  : combinado.situacao === "proximo"
                    ? "text-warning-fg"
                    : undefined
              }
            >
              {combinado.texto} · {formatInstantDate(processo.dueAt)}
            </span>
          )}

          <span>Aberto em {formatInstantDate(processo.startedAt)}</span>
          {/* Com rótulo (07/10/2026): o nome solto entre a data e os botões não
              dizia que era o responsável. */}
          <span>{processo.owner ? `Responsável: ${processo.owner.name}` : "Sem responsável"}</span>
          </>
        }
      />

      {/* Motivo e ações de situação são do processo inteiro: na largura toda,
          acima das colunas. Concluído e sem motivo, a faixa fica vazia e some
          (`empty:hidden`), sem deixar a margem. */}
      <div className="mb-6 flex flex-col gap-3 empty:hidden">
        {/* No `Aviso` neutro (15/10/2026): era uma caixa cinza montada à mão. A
            cor fica com o selo da situação, no topo. */}
        {processo.statusReason && (
          <Aviso tom="neutro">
            <p className="text-fg break-words">
              <span className="font-medium">Motivo:</span> {processo.statusReason}
              {processo.statusChangedAt && (
                <span className="text-fg-muted"> · desde {formatInstantDate(processo.statusChangedAt)}</span>
              )}
            </p>
          </Aviso>
        )}
        {agePorModulo && <SituacaoDoProcesso processoId={processo.id} status={processo.status} mudar={mudarSituacaoDoProcesso} />}
      </div>

      {/* Duas colunas no computador (escolha do Kauan na página de decisões,
          08/10/2026 — 10A): o roteiro à esquerda, e à direita o que se consulta
          ao lado dele — taxas, horas, conversa e documentos. Era uma pilha só,
          e Taxas, Horas e Conversa ficavam muito abaixo da dobra.

          - Do `xl` para cima, e não do `lg`: com o menu de 240px, no `lg` o
            conteúdo tem uns 736px e o roteiro ficaria com uns 300.
          - A conversa vai para a direita junto com os documentos: é apoio do
            roteiro, e assim as duas colunas, uma depois da outra, dão a mesma
            ordem de hoje no celular — sem `order` de CSS, que deixaria a ordem
            do leitor de tela diferente da que se vê.
          - As observações ficam no alto da coluna do roteiro, onde já estavam:
            são a história do processo (o cartão do Trello), fechadas numa linha.

          Toda seção é um cartão com o título dentro (07/10/2026), com o mesmo
          respiro entre elas. */}
      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_25rem] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* As observações já vinham na consulta e não apareciam em lugar
              nenhum. É onde a importação do Trello (06/10) põe descrição,
              checklists e comentários do cartão — fechado, porque é longo, e
              só aqui: o portal não lê `notes`. */}
          {processo.notes && <ObservacoesDoProcesso texto={processo.notes} />}

          {agePorModulo && avisos.length > 0 && (
            <Card as="section" aria-labelledby="avisos-da-junta" className="p-4 flex flex-col gap-4">
              <h2 id="avisos-da-junta" className="text-section font-semibold text-fg">
                Avisos da Junta por e-mail
              </h2>
              <AvisosDaJunta avisos={avisos} acoes={{ aplicar: aplicarAviso, descartar: descartarAviso }} embutido />
            </Card>
          )}

          <Card as="section" aria-labelledby="roteiro-do-processo" className="p-4 flex flex-col gap-3">
            <h2 id="roteiro-do-processo" className="text-section font-semibold text-fg">
              Roteiro
            </h2>
            <RoteiroDoProcesso
              etapas={etapas}
              podeEditar={agePorModulo && processo.concludedAt === null && !encerradoSemConclusao}
              acoes={{
                concluir: concluirEtapa,
                dispensar: dispensarEtapa,
                protocolar,
                deferir: deferirProtocolo,
                exigir: registrarExigencia,
                resolverExigencia,
                alternarItem: alternarItemDoChecklist,
              }}
            />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {/* Resumo no alto da coluna (Processo B, 04/11/2026): o prazo em
              barra e os números do processo sempre à vista, sem rolar até as
              taxas e as horas. */}
          <ResumoDoProcesso
            prazo={prazo}
            encerrado={processo.concludedAt !== null || encerradoSemConclusao}
            taxasCentavos={custo.totalCentavos}
            aPagarCentavos={custo.totalCentavos - custo.pagoCentavos}
            minutos={totalDeMinutos}
            proximoPrazo={proximoPrazo}
          />

          <TaxasDoProcesso
            taxas={taxas}
            custo={custo}
            edicao={!agePorModulo ? undefined : {
              processId: processo.id,
              apresentacoes: processo.protocols.map((p) => ({
                id: p.id,
                rotulo: `${p.organ.name} · ${p.attempt}ª apresentação${p.number ? ` · nº ${p.number}` : ""}`,
              })),
              podeExcluir: podeExcluir(ctx),
            }}
          />

          <HorasDoProcesso
            processId={processo.id}
            lancamentos={horas.map((h) => ({
              id: h.id,
              quem: h.user.name,
              minutos: h.minutes,
              dia: formatInstantDate(h.loggedOn),
              diaDoCampo: campoDaData(h.loggedOn),
              nota: h.note,
              // Corrige o próprio lançamento; apagar é só do administrador (13/10/2026).
              podeEditar: h.userId === ctx.userId,
              podeExcluir: podeExcluir(ctx),
              origem: seloDaOrigem(h.source, h.editedAt !== null, h.minutes),
              rastro: rastroDoDia(acoesPorDia.get(chaveDoRastro(h.userId, h.loggedOn)) ?? 0),
            }))}
            cronometro={
              processo.activeTimerUserId && processo.activeTimerStartedAt
                ? {
                    quem: donoDoCronometro ?? "Alguém",
                    desdeIso: processo.activeTimerStartedAt.toISOString(),
                    meu: processo.activeTimerUserId === ctx.userId,
                  }
                : null
            }
            podeAgir={agePorModulo && processo.concludedAt === null}
            acoes={{
              iniciar: iniciarCronometroDoProcesso,
              parar: pararCronometroDoProcesso,
              lancar: lancarHorasNoProcesso,
              editar: editarHorasDoProcesso,
              apagar: apagarHorasDoProcesso,
            }}
          />

          {temRegistroNaJunta && (
            <RegistroNaJunta
              processId={processo.id}
              nire={processo.company.nire}
              dataCampo={campoDaData(processo.company.juntaRegistradoEm)}
              dataTexto={processo.company.juntaRegistradoEm ? formatInstantDate(processo.company.juntaRegistradoEm) : null}
              quadroGuardado={quadrosDoProcesso > 0}
              temSocios={sociosNaSociedade > 0}
              hoje={campoDaData(new Date())}
              sociosHref={`${enderecoDe("empresa", processo.company)}/socios`}
              podeAgir={agePorModulo}
            />
          )}
          {/* Os modelos do escritório preenchidos com o cadastro (27/11/2026,
              funcionalidade-891): perto das taxas e horas, que também são do
              trabalho da equipe, e não no painel da conversa, que o cliente vê. */}
          <GerarDocumentoDoProcesso
            processId={processo.id}
            modelos={paraGerar.modelos}
            participantes={paraGerar.participantes}
            escolhidos={paraGerar.escolhidos}
            historico={paraGerar.historico.map((h) => ({
              id: h.id,
              nomeArquivo: h.nomeArquivo,
              modelo: h.modelo,
              geradoPor: h.geradoPor,
              geradoEm: formatInstantDate(h.geradoEm),
              nosArquivos: h.driveFileId !== null,
            }))}
            podeGerirModelos={gereModelos}
            podeAgir={agePorModulo}
          />

          {/* Conversa e documentos num painel lateral (Processo B, 04/11/2026):
              eram dois cartões altos aqui, com a caixa de mensagem aberta. */}
          {conversa && (
            <ConversaEmPainel resumo={resumoDaConversa}>
              <section aria-labelledby="painel-conversa" className="flex flex-col gap-4">
                {/* Quem vê a mensagem está no artigo de ajuda e no botão "Enviar ao cliente" (17/11/2026, melhoria-707). */}
                <h3 id="painel-conversa" className="text-ui font-semibold text-fg">Mensagens</h3>
                {conversa.limitada && (
                  <p className="text-fs-2 text-fg-muted">Mostrando só as mensagens mais recentes.</p>
                )}
                {conversa.mensagens.length > 0 && (
                  <ConversaDaPendencia
                    mensagens={conversa.mensagens}
                    baseDoDownload="/api/processos/documentos"
                    ladoDeQuemVe="EQUIPE"
                  />
                )}
                {agePorModulo && (
                  <ResponderPendencia
                    alvo={processo.id}
                    campo="processId"
                    acao={enviarMensagemNoProcesso}
                    rotulo="Enviar ao cliente"
                    dica="Anexe PDF, PNG, JPG ou XML de até 10 MB."
                    extras={<CampoGuardarNosArquivos companyId={processo.company.id} destinos={destinos} id="processo-msg-guardar" />}
                  />
                )}
              </section>

              <section aria-labelledby="painel-documentos" className="flex flex-col gap-4 border-t border-border pt-5">
                <h3 id="painel-documentos" className="text-ui font-semibold text-fg">
                  Documentos <span className="text-fg-muted font-normal tabular-nums">({conversa.documentos.length})</span>
                </h3>
                <DocumentosDoProcesso
                  processId={processo.id}
                  documentos={conversa.documentos}
                  baseDoDownload="/api/processos/documentos"
                  acao={agePorModulo ? adicionarDocumentosAoProcesso : undefined}
                  ladoDeQuemVe="EQUIPE"
                  dica="O cliente vê e é avisado."
                  extras={<CampoGuardarNosArquivos companyId={processo.company.id} destinos={destinos} id="processo-doc-guardar" />}
                />
              </section>
            </ConversaEmPainel>
          )}
        </div>
      </div>

      {/* Fica a versão; o porquê do congelamento foi para o artigo de ajuda (17/11/2026, melhoria-707). */}
      <p className="mt-6 text-micro text-fg-muted">Roteiro versão {processo.template.version}, congelado na abertura.</p>
    </PageContainer>
  );
}
