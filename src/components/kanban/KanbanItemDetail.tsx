import Link from "next/link";
import { sanitizeDocumentHtml } from "@/lib/clientDocuments";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { getPrisma } from "@/lib/prisma";
import { DescriptionEditor } from "@/components/kanban/DescriptionEditor";
import { ActivityFeed, type FeedItem, type TaskMentionCandidate } from "@/components/kanban/ActivityFeed";
import { TaskAttachmentsSection } from "@/components/kanban/TaskAttachmentsSection";
import { listDocuments } from "@/lib/documents";
import { SubtasksSection } from "@/components/kanban/SubtasksSection";
import { ChecklistSection } from "@/components/kanban/ChecklistSection";
import { LinkedItemsSection } from "@/components/kanban/LinkedItemsSection";
import { DetailSection } from "@/components/kanban/DetailSection";
import { TaskFieldsPanel } from "@/components/kanban/TaskFieldsPanel";
import { prioridadeNoCampo } from "@/lib/kanban/camposDaTarefa";
import { CompletionBanner } from "@/components/kanban/CompletionBanner";
import { BarraDaTarefa } from "@/components/kanban/BarraDaTarefa";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ArrowRight, Briefcase, ChevronRight, Inbox } from "lucide-react";
import { SeloDaSolicitacao } from "@/components/solicitacoes/SelosDaSolicitacao";
import { podeVerSolicitacao } from "@/lib/solicitacoes/acesso";
import { emAberto } from "@/lib/solicitacoes/regras";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { SeloAutomatico } from "@/components/kanban/SeloAutomatico";
import { aceitaSubatividade, ancestrais, contarFilhas, descendentes, montarArvore } from "@/lib/kanban/subatividades";
import {
  moverItem,
  adicionarNota,
  editarNota,
  excluirNota,
  excluirItem,
  atualizarPrazoPrioridade,
  atualizarDescricao,
  alternarTagItem,
  alternarResponsavelItem,
  alternarObservadorItem,
  criarSubtarefa,
  excluirSubtarefa,
  criarChecklistItem,
  alternarChecklistItem,
  editarChecklistItem,
  excluirChecklistItem,
  reordenarChecklistItem,
  concluirTarefa,
  reabrirTarefa,
  atualizarEstimativa,
  iniciarCronometro,
  pararCronometro,
  criarLinkItem,
  removerLinkItem,
  editarLancamentoTempo,
  excluirLancamentoTempo,
  trocarCapaDoItem,
} from "@/app/(app)/kanban/actions";
import { EtiquetaDaCor, FaixaDaCapa } from "@/components/kanban/CapaDoCartao";
import { capaDoCartao, ehTrocaDeCapa } from "@/lib/kanban/capa";
import { feriadosDoTenant } from "@/lib/societario/fila";
import { prazoDoProcesso } from "@/lib/societario/processo";
import { prazoCombinado } from "@/lib/societario/dados-do-processo";
import { PRIORIDADE_LABEL } from "@/lib/societario/prioridade";
import { ListaDeHoras } from "@/components/shared/ListaDeHoras";
import { campoDaData } from "@/lib/societario/datas";
import { boardPath, trilhaDaLista } from "@/lib/kanbanPaths";
import { getSectorMaps } from "@/lib/sectors";
import { getAuthContext, canManageSector, canViewSector, podeExcluir } from "@/lib/auth/context";
import { poderesNaLista } from "@/lib/kanban/permissaoDoEspacoServidor";
import { accessiblePipelineWhere } from "@/lib/auth/scope";
import { getSectorUsers } from "@/lib/sectorUsers";
import { formatCalendarDate, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { duracaoDoLancamento } from "@/lib/horas/edicao";
import { alvoDoEndereco, endereco, enderecoDe, idCurto, segmentoDaTarefa } from "@/lib/enderecoCurto";
import { EnderecoCurtoDaTarefa } from "./EnderecoCurtoDaTarefa";
import { lerDiretoria } from "@/lib/societario/paraDiretoria";
import { diretoriaDoResumo } from "@/lib/societario/paraDiretoriaServidor";

const ACTIVITY_LABEL: Record<string, string> = {
  NOTE: "Nota",
  STATUS_CHANGE: "Mudança de estágio",
  DOCUMENT: "Documento",
  HANDOFF: "Transferência",
  MENTION: "Menção",
  CREATED: "Atividade criada",
  PRIORITY_CHANGE: "Prioridade alterada",
  DUE_DATE_CHANGE: "Prazo alterado",
  DESCRIPTION_CHANGE: "Descrição alterada",
  ASSIGNEE_CHANGE: "Responsável alterado",
  TAG_CHANGE: "Etiqueta alterada",
  CHECKLIST_CHANGE: "Checklist alterado",
  SUBTASK_CHANGE: "Subatividade alterada",
  COMPLETED: "Atividade concluída",
  REOPENED: "Atividade reaberta",
  TIME_LOGGED: "Tempo apontado",
};

const IMPORTANT_ACTIVITY_TYPES = new Set([
  "STATUS_CHANGE", "HANDOFF", "CREATED", "PRIORITY_CHANGE", "DUE_DATE_CHANGE", "ASSIGNEE_CHANGE", "DOCUMENT",
  "COMPLETED", "REOPENED",
]);

type Props = {
  id: string;
  itemId: string;
  /** false dentro do modal — o contexto do quadro já fica visível atrás. */
  showBreadcrumb?: boolean;
};

// Conteúdo do detalhe de um item de Kanban — usado tanto pela rota completa
// (/kanban/[id]/itens/[itemId]) quanto pelo modal interceptado que abre sobre
// o quadro, evitando duplicar a busca de dados e o JSX entre as duas.
export async function KanbanItemDetail({ id, itemId: itemDaRota, showBreadcrumb = true }: Props) {
  const ctx = await getAuthContext();
  const tenantId = ctx.tenantId;
  // A tarefa pelo uuid ou pelo id curto, tarefa-77 (10/11/2026, pedido do
  // Kauan): o modal sobre o quadro não redireciona; a página cheia passa o
  // endereço do uuid para o curto antes de chegar aqui.
  const alvo = alvoDoEndereco("tarefa", itemDaRota);
  if (!alvo) notFound();

  const prisma = getPrisma();
  const [pipeline, item] = await Promise.all([
    prisma.pipeline.findFirst({
      where: { id, ...accessiblePipelineWhere(ctx) },
      include: {
        stages: { orderBy: { order: "asc" } },
        // Para a trilha da página cheia (setor › espaço › pasta › lista).
        space: { select: { id: true, name: true } },
        folder: { select: { id: true, name: true } },
      },
    }),
    prisma.pipelineItem.findFirst({
      where: { ...alvo, tenantId },
      include: {
        tags: { select: { tagId: true } },
        assignees: { select: { userId: true } },
        watchers: { select: { userId: true } },
        // A solicitação do cliente que o cartão acompanha (09/11/2026).
        serviceRequest: { select: { id: true, number: true, status: true, sectorCode: true, assigneeId: true } },
        // O processo societário que o cartão acompanha (27/11/2026, funcionalidade-844).
        // Prazo, prioridade e cor do tipo saem do processo (BUG-1299, 10/12/2026).
        processo: {
          select: {
            id: true,
            number: true,
            dueAt: true,
            priority: true,
            startedAt: true,
            concludedAt: true,
            type: { select: { color: true, expectedDaysMin: true, expectedDaysMax: true, variableFlow: true } },
          },
        },
      },
    }),
  ]);

  if (!pipeline || !item) notFound();
  const itemId = item.id;

  // O cartão do processo: o caminho até ele só para quem abre os Processos
  // (módulo ligado e o setor dele); para os outros, o campo diz de onde vem.
  const processo = item.processo;
  const hrefDoProcesso =
    processo &&
    (await isModuleEnabled(tenantId, "societario_processos")) &&
    canViewSector(ctx, (await setoresDoModulo(tenantId, "societario_processos")) ?? "societario")
      ? enderecoDe("processo", { id: processo.id, number: processo.number })
      : null;

  // O botão da solicitação só leva a ela quem pode abri-la: com o módulo
  // desligado ou a solicitação encaminhada a outro setor, a tela seria 404.
  const solicitacao = item.serviceRequest;
  const abreASolicitacao =
    !!solicitacao && podeVerSolicitacao(ctx, solicitacao) && (await isModuleEnabled(tenantId, "portal_solicitacoes"));

  // Excluir card, subtarefa, comentário e item de checklist é só do
  // administrador desde 13/10/2026 — era o gestor do setor (canManageSector).
  // O gestor segue corrigindo o apontamento de tempo de qualquer pessoa.
  const canDelete = podeExcluir(ctx);
  // O cartão de processo sai com o processo, não pelo quadro (27/11/2026); os
  // comentários, o checklist e as subatividades dele seguem a regra de sempre.
  const podeExcluirCartao = canDelete && !processo;
  const canManage = canManageSector(ctx, pipeline.sectorCode);
  // Editar os campos e comentar, pela permissão do espaço (05/11/2026): no
  // nível "Comentário" o colaborador comenta sem editar.
  const poderes = await poderesNaLista(ctx, pipeline);
  const canAct = poderes.editar;
  const podeComentar = poderes.comentar;

  const [entity, activities, sectorTags, sectorUsers, documents, activeTimerUser, otherItems] = await Promise.all([
    !item.entityId
      ? Promise.resolve(null)
      : item.entityType === "COMPANY"
        ? prisma.company.findFirst({ where: { id: item.entityId, tenantId }, select: { id: true, number: true, name: true } })
        : prisma.person.findFirst({ where: { id: item.entityId, tenantId }, select: { id: true, number: true, name: true } }),
    prisma.activity.findMany({
      where: { pipelineItemId: itemId, tenantId },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, name: true, photoUrl: true } } },
    }),
    prisma.tag.findMany({
      where: { tenantId, sectorCode: pipeline.sectorCode },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
    getSectorUsers(tenantId, pipeline.sectorCode),
    listDocuments(tenantId, "PIPELINE_ITEM", itemId),
    item.activeTimerUserId
      ? prisma.user.findFirst({ where: { id: item.activeTimerUserId }, select: { id: true, name: true } })
      : Promise.resolve(null),
    // Candidatas pra "vincular atividade" / "mencionar atividade no comentário" —
    // qualquer item do mesmo pipeline, exceto o próprio.
    prisma.pipelineItem.findMany({
      where: { pipelineId: id, tenantId, id: { not: itemId } },
      select: { id: true, number: true, title: true, entityId: true, entityType: true },
      take: 200,
    }),
  ]);

  const [itensDaLista, checklistItems, mentionUsers, lastCompletion, links, timeEntries] = await Promise.all([
    // A árvore da lista numa leitura só (06/11/2026): dela saem os pais deste
    // item (a trilha no topo e o nível dele), as filhas, o "0/1" de cada uma e
    // o que vai junto ao concluir ou excluir. Só as colunas que a conta usa.
    prisma.pipelineItem.findMany({
      where: { pipelineId: item.pipelineId, tenantId },
      select: {
        id: true, number: true, parentItemId: true, title: true, entityId: true, order: true, createdAt: true,
        stage: { select: { name: true, color: true, isTerminal: true, type: true } },
      },
    }),
    prisma.checklistItem.findMany({ where: { pipelineItemId: itemId, tenantId }, orderBy: { order: "asc" } }),
    // @menção em comentário pode citar qualquer usuário do tenant (não só do
    // setor) — mesma regra do autocomplete de Transferências.
    prisma.user.findMany({ where: { tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.activity.findFirst({
      where: { pipelineItemId: itemId, tenantId, type: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true } } },
    }),
    // Recíproco: item pode ser a origem (pipelineItemId) OU o alvo (linkedItemId)
    // do vínculo — precisa das duas direções pra "Atividades relacionadas" aparecer
    // dos dois lados quando A vincula B.
    prisma.pipelineItemLink.findMany({
      where: { tenantId, OR: [{ pipelineItemId: itemId }, { linkedItemId: itemId }] },
      include: {
        pipelineItem: { select: { id: true, number: true, title: true, entityId: true, entityType: true } },
        linkedItem: { select: { id: true, number: true, title: true, entityId: true, entityType: true } },
      },
    }),
    // Horas apontadas no card (13/10/2026): a lista com "Editar" — o cronômetro
    // grava aqui, e apagar ficou só com o administrador.
    prisma.timeEntry.findMany({
      where: { tenantId, pipelineItemId: itemId },
      orderBy: [{ loggedOn: "desc" }, { createdAt: "desc" }],
      take: 50,
      select: { id: true, minutes: true, note: true, loggedOn: true, userId: true, user: { select: { name: true } } },
    }),
  ]);

  const currentStage = pipeline.stages.find((s) => s.id === item.stageId);
  const isCompleted = currentStage?.isTerminal ?? false;
  const basePath = boardPath(pipeline);

  // "Outro lado" do vínculo relativo ao item atual — pipelineItem quando o
  // item atual é o alvo (linkedItemId), linkedItem quando é a origem.
  const relatedItems = links.map((l) => (l.pipelineItemId === itemId ? l.linkedItem : l.pipelineItem));

  // Resolve nomes de entidade pras candidatas/links/parent, numa rodada só.
  const entityIdsToResolve = new Set<string>();
  for (const o of otherItems) if (o.entityId) entityIdsToResolve.add(o.entityId);
  for (const r of relatedItems) if (r.entityId) entityIdsToResolve.add(r.entityId);
  const [resolvedCompanies, resolvedPeople] = await Promise.all([
    entityIdsToResolve.size > 0 ? prisma.company.findMany({ where: { id: { in: [...entityIdsToResolve] }, tenantId }, select: { id: true, name: true } }) : Promise.resolve([]),
    entityIdsToResolve.size > 0 ? prisma.person.findMany({ where: { id: { in: [...entityIdsToResolve] }, tenantId }, select: { id: true, name: true } }) : Promise.resolve([]),
  ]);
  const resolvedNames: Record<string, string> = {};
  for (const c of resolvedCompanies) resolvedNames[c.id] = c.name;
  for (const p of resolvedPeople) resolvedNames[p.id] = p.name;
  function nameFor(o: { title: string | null; entityId: string | null }): string {
    return o.title ?? (o.entityId ? resolvedNames[o.entityId] : null) ?? "(sem título)";
  }

  // A árvore: os pais (de cima até o imediato), o nível deste item e as filhas.
  const porId = new Map(itensDaLista.map((i) => [i.id, i]));
  const pais = ancestrais(porId, itemId);
  const profundidade = pais.length;
  // O item entra como raiz, para a subárvore dele sair inteira e ordenada.
  const noDoItem = montarArvore(itensDaLista.map((i) => (i.id === itemId ? { ...i, parentItemId: null } : i))).find((n) => n.id === itemId);
  const filhas = noDoItem?.filhas ?? [];
  const abaixoDoItem = noDoItem ? descendentes(noDoItem) : [];
  const concluida = (i: { stage: { isTerminal: boolean } }) => i.stage.isTerminal;
  // Os pais herdam a empresa do item; o nome deles sai do título ou dela.
  const nomeDoPai = (p: { title: string | null }) => p.title ?? entity?.name ?? "(sem título)";

  const deleteAction = excluirItem.bind(null, id, itemId);
  const addNoteAction = adicionarNota.bind(null, id, itemId);
  const editNoteAction = editarNota.bind(null, id, itemId);
  const deleteNoteAction = excluirNota.bind(null, id, itemId);
  const datesAction = atualizarPrazoPrioridade.bind(null, id, itemId);
  const descricaoAction = atualizarDescricao.bind(null, id, itemId);
  const tagToggleAction = alternarTagItem.bind(null, id, itemId);
  const assigneeToggleAction = alternarResponsavelItem.bind(null, id, itemId);
  const watcherToggleAction = alternarObservadorItem.bind(null, id, itemId);

  const createSubtaskAction = criarSubtarefa.bind(null, itemId);
  const deleteSubtaskAction = excluirSubtarefa.bind(null, itemId);
  const createChecklistAction = criarChecklistItem.bind(null, itemId);
  const toggleChecklistAction = alternarChecklistItem.bind(null, itemId);
  const editChecklistAction = editarChecklistItem.bind(null, itemId);
  const deleteChecklistAction = excluirChecklistItem.bind(null, itemId);
  const reorderChecklistAction = reordenarChecklistItem.bind(null, itemId);
  const concluirAction = concluirTarefa.bind(null, id, itemId);
  const reabrirAction = reabrirTarefa.bind(null, id, itemId);
  const estimateAction = atualizarEstimativa.bind(null, id, itemId);
  const startTimerAction = iniciarCronometro.bind(null, id, itemId);
  const stopTimerAction = pararCronometro.bind(null, id, itemId);
  const createLinkAction = criarLinkItem.bind(null, id, itemId);
  const deleteLinkAction = removerLinkItem.bind(null, id, itemId);
  const editTimeEntryAction = editarLancamentoTempo.bind(null, id, itemId);
  const deleteTimeEntryAction = excluirLancamentoTempo.bind(null, id, itemId);
  const capaAction = trocarCapaDoItem.bind(null, id, itemId);
  // A escolhida no cartão vence; sem ela, a cor do tipo do processo — a mesma
  // regra do cartão no quadro (BUG-1299, 10/12/2026: o detalhe lia só a do cartão).
  const capa = capaDoCartao({ coverColor: item.coverColor, corDoTipo: processo?.type.color })?.cor ?? null;

  const taskCandidates: TaskMentionCandidate[] = otherItems.map((o) => ({ id: o.id, name: nameFor(o), href: `${basePath}/itens/${segmentoDaTarefa(o)}` }));

  // Monta o feed: comentários (NOTE) de topo + eventos, com respostas
  // aninhadas sob cada comentário. Edita o autor (como o `editarNota` exige);
  // exclui só o administrador (13/10/2026).
  function canEditNote(noteUserId: string): boolean {
    return podeComentar && noteUserId === ctx.userId;
  }
  // Os comentários marcados "Avisar a diretoria" (02/12/2026, funcionalidade-989).
  // Em qualquer tarefa, com os nomes de quem recebe, desde 16/12/2026 (MEL-1370).
  const [avisosDaDiretoria, diretoria] = await Promise.all([
    prisma.avisoParaDiretoria.findMany({ where: { tenantId, pipelineItemId: itemId }, select: { activityId: true, destinatarios: true } }),
    diretoriaDoResumo(tenantId),
  ]);
  const idsEscolhidos = [...new Set(avisosDaDiretoria.flatMap((a) => lerDiretoria(a.destinatarios)))];
  const foraDaLista = idsEscolhidos.filter((id) => !diretoria.some((p) => p.id === id));
  const nomeDaDiretoria = new Map(
    [
      ...diretoria,
      // Quem saiu de "Quem recebe" depois do comentário continua com o nome nele.
      ...(foraDaLista.length > 0 ? await prisma.user.findMany({ where: { tenantId, id: { in: foraDaLista } }, select: { id: true, name: true } }) : []),
    ].map((p) => [p.id, p.name]),
  );
  const paraDiretoria = new Map(
    avisosDaDiretoria.map((a) => [a.activityId, lerDiretoria(a.destinatarios).map((id) => nomeDaDiretoria.get(id)).filter((n): n is string => !!n)]),
  );
  const repliesByParent = new Map<string, typeof activities>();
  for (const a of activities) {
    if (a.parentActivityId) {
      const list = repliesByParent.get(a.parentActivityId) ?? [];
      list.push(a);
      repliesByParent.set(a.parentActivityId, list);
    }
  }
  const feedItems: FeedItem[] = activities
    .filter((a) => !a.parentActivityId)
    .map((a) => ({
      id: a.id,
      type: a.type,
      // A troca de capa é gravada como TAG_CHANGE com a marca da capa (27/11/2026).
      label: a.type === "TAG_CHANGE" && ehTrocaDeCapa(a.metadata) ? "Capa alterada" : (ACTIVITY_LABEL[a.type] ?? a.type),
      createdAtLabel: formatInstantDateTime(a.createdAt),
      userId: a.user.id,
      userName: a.user.name,
      userPhotoUrl: a.user.photoUrl,
      content: a.content,
      importante: IMPORTANT_ACTIVITY_TYPES.has(a.type),
      isComment: a.type === "NOTE",
      edited: a.editedAt != null,
      canEdit: a.type === "NOTE" && canEditNote(a.user.id),
      canDelete: a.type === "NOTE" && canDelete,
      paraDiretoria: paraDiretoria.get(a.id) ?? null,
      replies: (repliesByParent.get(a.id) ?? [])
        .slice()
        .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
        .map((r) => ({
          id: r.id,
          userId: r.user.id,
          userName: r.user.name,
          userPhotoUrl: r.user.photoUrl,
          createdAtLabel: formatInstantDateTime(r.createdAt),
          content: r.content,
          edited: r.editedAt != null,
          canEdit: canEditNote(r.user.id),
          canDelete,
        })),
    }));

  // Os campos que o processo manda, lidos dele na hora (BUG-1299, 10/12/2026):
  // o prazo do tipo em dias úteis (o "estourado" da fila), o combinado quando
  // houver e a prioridade na escala do processo.
  const agora = new Date();
  const camposDoProcesso = processo
    ? {
        href: hrefDoProcesso,
        prazoDoTipo: prazoDoProcesso(processo.type, processo, agora, await feriadosDoTenant(tenantId)),
        combinado: processo.dueAt ? { data: processo.dueAt.toISOString(), ...prazoCombinado(processo.dueAt, agora) } : null,
        prioridade: processo.priority,
      }
    : null;

  const title = item.title ?? entity?.name ?? "(removido)";
  // A faixa de Campos fechada diz o principal na linha (04/12/2026, MEL-1049).
  // O cartão de processo segue o prazo combinado do processo, como a faixa aberta.
  const prazoDosCampos = processo ? processo.dueAt : item.dueDate;
  const nomesDosResponsaveis = sectorUsers.filter((u) => item.assignees.some((a) => a.userId === u.id)).map((u) => u.name);
  const resumoDosCampos = [
    currentStage?.name,
    prazoDosCampos ? `até ${formatCalendarDate(prazoDosCampos)}` : null,
    nomesDosResponsaveis.length > 2 ? `${nomesDosResponsaveis.slice(0, 2).join(", ")} +${nomesDosResponsaveis.length - 2}` : nomesDosResponsaveis.join(", ") || null,
    processo
      ? `prioridade ${PRIORIDADE_LABEL[processo.priority].toLowerCase()}`
      : item.priority > 0
        ? `prioridade ${prioridadeNoCampo(item.priority).toLowerCase()}`
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // A linha embaixo do título só quando tem o que mostrar (07/12/2026, Notion
  // 07/12, ponto 2): vazia, ela ainda somava 12px entre o título e os Campos.
  const temMeta = (!canAct && !!capa) || !!entity || !!solicitacao || !!processo;
  // Sem breadcrumb = dentro do modal (KanbanItemModal já reserva uma altura
  // fixa pro painel) — nesse caso o cabeçalho fica fixo e só o corpo (grid de
  // duas colunas) ocupa o espaço restante, permitindo que cada coluna role de
  // forma independente em vez de uma rolagem única do modal inteiro (que
  // obrigava rolar até o fim só pra alcançar a caixa de comentário).
  // Desde 07/12/2026 (Notion 07/12, ponto 2) os Campos moram na coluna da
  // esquerda: abrir ou fechar não empurra mais os comentários para baixo.
  const isModal = !showBreadcrumb;
  const nomeDoSetor = showBreadcrumb
    ? ((await getSectorMaps(tenantId)).labels[pipeline.sectorCode] ?? pipeline.sectorCode)
    : pipeline.sectorCode;

  return (
    <div className={isModal ? "flex flex-col h-full min-h-0" : undefined}>
      {isModal && <EnderecoCurtoDaTarefa daRota={itemDaRota} curto={segmentoDaTarefa(item)} />}
      {/* A trilha pelo `Breadcrumb` compartilhado (07/10/2026) — era escrita à
          mão. No caminho que a lista mostra, e não a partir de "Kanban" (15/10/2026). */}
      {showBreadcrumb && (
        <Breadcrumb className="mb-4!" items={[...trilhaDaLista(pipeline, nomeDoSetor), { label: title, truncate: true }]} />
      )}

      {/* A capa no topo da tarefa aberta, como no Trello (02/12/2026,
          melhoria-952): no modal encosta nas bordas da janela; na página
          cheia, uma faixa com os cantos arredondados. */}
      {capa && <FaixaDaCapa cor={capa} className={isModal ? "h-8!" : "h-8! rounded-lg mb-3"} />}

      {/* A barra do topo (melhoria-952, escolha P3-A: A): número e trilha à
          esquerda; Concluir, Capa, ⋯ e o X à direita, no mesmo lugar com ou
          sem capa. */}
      <div className={isModal ? "flex-shrink-0 border-b border-border px-6 py-2.5" : "mb-4 border-b border-border pb-3"}>
        <BarraDaTarefa
          numero={idCurto("tarefa", item.number)}
          trilha={[pipeline.folder?.name, pipeline.name].filter((p): p is string => !!p)}
          nome={title}
          capa={canAct ? { valor: item.coverColor, onEscolher: capaAction } : null}
          // Concluir e reabrir o cartão de processo é pelo processo (27/11/2026).
          conclusao={
            canAct && !processo
              ? {
                  concluida: isCompleted,
                  subatividadesAbertas: abaixoDoItem.filter((s) => !concluida(s)).length,
                  concluir: concluirAction,
                  reabrir: reabrirAction,
                }
              : null
          }
          excluir={podeExcluirCartao ? { subatividades: abaixoDoItem.length, acao: deleteAction } : null}
          noModal={isModal}
        />
      </div>

      <div className={isModal ? "flex flex-1 flex-col min-h-0 overflow-y-auto lg:overflow-hidden px-6 pt-4 pb-6" : undefined}>
        <div>
          {/* Os pais, de cima até o imediato (06/11/2026): com vários níveis, o
              "← Subtarefa de X" sozinho não dizia onde a subatividade mora. */}
          {pais.length > 0 && (
            <nav aria-label="Atividades acima desta" className="mb-1">
              <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-fs-2 text-fg-muted">
                <li className="flex-shrink-0">Subatividade de</li>
                {pais.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-1 min-w-0">
                    {i > 0 && <ChevronRight size={12} aria-hidden className="flex-shrink-0" />}
                    <Link
                      href={`${basePath}/itens/${segmentoDaTarefa(p)}`}
                      title={nomeDoPai(p)}
                      className="truncate max-w-[16rem] underline-offset-2 hover:text-fg hover:underline transition-colors"
                    >
                      {nomeDoPai(p)}
                    </Link>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {/* O título pelo `PageHeader` (05/12/2026, MEL-1068), com a linha da
              ficha, da solicitação e do processo no `meta`: era um <h1> à mão.
              O `id` dá nome ao modal da tarefa (`KanbanItemModal`): o leitor de
              tela anunciava "Detalhe do item" para toda tarefa. */}
          <PageHeader
            title={<span id="titulo-da-tarefa">{title}</span>}
            // Os Campos logo abaixo do título (07/12/2026, Notion 07/12, ponto 2).
            colado
            meta={
              temMeta && <>
                {!canAct && capa && <EtiquetaDaCor cor={capa}>Capa: {capa.nome}</EtiquetaDaCor>}
                {entity && item.title && <span className="text-fs-3 text-fg-muted">{entity.name}</span>}
                {entity && (
                  <Button
                    href={enderecoDe(item.entityType === "COMPANY" ? "empresa" : "pessoa", entity)}
                    variant="secondary"
                    size="xs"
                  >
                    Ver ficha completa <ArrowRight size={11} />
                  </Button>
                )}
                {/* O cartão nasceu de uma solicitação do cliente (09/11/2026): o
                    caminho até ela, com a situação, ao lado da ficha da empresa. */}
                {solicitacao &&
                  (abreASolicitacao ? (
                    <Button href={endereco("solicitacao", solicitacao.number)} variant="secondary" size="xs">
                      <Inbox size={11} aria-hidden /> Solicitação nº {solicitacao.number}
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-fs-2 text-fg-muted">
                      <Inbox size={11} aria-hidden /> Solicitação nº {solicitacao.number}
                    </span>
                  ))}
                {solicitacao && <SeloDaSolicitacao status={solicitacao.status} lado="EQUIPE" />}
                {/* O cartão que o processo abriu (27/11/2026, funcionalidade-844):
                    o selo de origem e o caminho até o processo. */}
                {processo && <SeloAutomatico processo={processo.number} />}
                {processo && hrefDoProcesso && (
                  <Button href={hrefDoProcesso} variant="secondary" size="xs">
                    <Briefcase size={11} aria-hidden /> Abrir processo
                  </Button>
                )}
                {/* As explicações do processo e da solicitação numa linha própria. */}
                {processo && (
                  <p className="basis-full text-fs-2 text-fg-muted">
                    A coluna, o responsável, a prioridade e o prazo vêm do Processo nº {processo.number}: para mudar, registre no processo.
                    Comentário, etiqueta, anexo, checklist e capa ficam livres aqui.
                  </p>
                )}
                {solicitacao && (
                  <p className="basis-full text-fs-2 text-fg-muted">
                    {emAberto(solicitacao.status)
                      ? "A coluna deste cartão segue a situação da solicitação. Pôr na coluna concluída conclui a solicitação e avisa o cliente."
                      : "A solicitação está encerrada, e o cartão fica na coluna concluída. Para reabrir o cartão, reabra a solicitação."}
                  </p>
                )}
              </>
            }
          />
        </div>

        <CompletionBanner
          isCompleted={isCompleted}
          completedByLabel={
            isCompleted && lastCompletion
              ? `Concluída em ${formatInstantDate(lastCompletion.createdAt)} por ${lastCompletion.user.name}`
              : isCompleted
                ? "Atividade concluída"
                : null
          }
        />

        <div
          // Coluna de comentários de 380px → 420px: a barra de rolagem do feed
          // encostava no texto das mensagens e no campo de comentário.
          // Na página, a altura da linha é a da coluna da esquerda (07/12/2026,
          // Notion 07/12, ponto 2): a dos comentários não conta (`contain-size`
          // na caixa dela), e o feed acompanha a rolagem com teto na tela.
          className={`grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-4 items-stretch ${
            isModal ? "flex-1 min-h-0 lg:[grid-template-rows:minmax(0,1fr)]" : ""
          }`}
        >
          <div className={`flex flex-col gap-4 min-w-0 ${isModal ? "lg:overflow-y-auto lg:min-h-0" : ""}`}>
            {/* As seções recolhem (02/12/2026, melhoria-988, CHA-23 do Societário):
                com conteúdo abrem abertas, como no Trello; vazias abrem fechadas,
                com o "+ Adicionar" na linha; o navegador lembra, por tarefa. A
                `key` zera a escolha ao trocar de tarefa no mesmo modal. */}
            <div key={itemId} className="flex flex-col gap-2">
              {/* Os Campos voltam a ser a primeira caixa da coluna da esquerda,
                  como antes da faixa horizontal do MEL-1049 (07/12/2026, Notion
                  07/12, ponto 12): uma linha por campo, nome à esquerda e valor
                  à direita, na caixa branca das outras seções. Fica o que entrou
                  depois: o resumo com situação, prazo, responsáveis e
                  prioridade na linha fechada. Saiu a variante sem moldura do
                  MEL-1135 (06/12): o Kauan pediu o desenho de antes. */}
              <DetailSection
                itemId={itemId}
                secao="campos"
                title="Campos"
                temConteudo
                summary={resumoDosCampos}
              >
                <TaskFieldsPanel
                  canAct={canAct}
                  itemId={itemId}
                  stages={pipeline.stages.map((s) => ({ id: s.id, name: s.name, type: s.type }))}
                  currentStageId={item.stageId}
                  moveAction={moverItem}
                  dueDate={item.dueDate ? item.dueDate.toISOString() : null}
                  startDate={item.startDate ? item.startDate.toISOString() : null}
                  recurring={item.recurring}
                  recurrenceFrequency={item.recurrenceFrequency}
                  priority={item.priority}
                  datesAction={datesAction}
                  estimateMinutes={item.estimateMinutes}
                  estimateAction={estimateAction}
                  activeTimer={item.activeTimerUserId && item.activeTimerStartedAt ? {
                    userId: item.activeTimerUserId,
                    userName: activeTimerUser?.name ?? "Alguém",
                    startedAt: item.activeTimerStartedAt.toISOString(),
                  } : null}
                  currentUserId={ctx.userId}
                  startTimerAction={startTimerAction}
                  stopTimerAction={stopTimerAction}
                  allTags={sectorTags}
                  selectedTagIds={item.tags.map((t) => t.tagId)}
                  tagToggleAction={tagToggleAction}
                  allUsers={sectorUsers}
                  selectedUserIds={item.assignees.map((a) => a.userId)}
                  assigneeToggleAction={assigneeToggleAction}
                  selectedWatcherIds={item.watchers.map((w) => w.userId)}
                  watcherToggleAction={watcherToggleAction}
                  doProcesso={camposDoProcesso}
                />
              </DetailSection>

              {(item.description || canAct) && (
                <DetailSection itemId={itemId} secao="descricao" title="Descrição" temConteudo={!!item.description} podeAdicionar={canAct}>
                  {/* Sanitizada de novo ao abrir (MEL-1032, 07/12/2026): a tela salva limpa,
                      mas a obrigação por regime e a recorrente gravam a descrição
                      direto, com o texto do modelo digitado por quem gere o setor. */}
                  <DescriptionEditor canAct={canAct} description={item.description ? sanitizeDocumentHtml(item.description) : item.description} action={descricaoAction} embutido />
                </DetailSection>
              )}

              {/* Em qualquer nível (06/11/2026; era só na atividade de cima). No
                  último nível, sem filhas, a seção fica para dizer o porquê. */}
              {(filhas.length > 0 || canAct) && (
                <DetailSection
                  itemId={itemId}
                  secao="subatividades"
                  title="Subatividades"
                  temConteudo={filhas.length > 0}
                  podeAdicionar={canAct && aceitaSubatividade(profundidade)}
                  summary={
                    filhas.length > 0
                      ? `${filhas.filter(concluida).length}/${filhas.length}`
                      : undefined
                  }
                >
                  <SubtasksSection
                    canAct={canAct}
                    canDelete={canDelete}
                    basePath={basePath}
                    pipelineId={id}
                    noLimite={!aceitaSubatividade(profundidade)}
                    subtasks={filhas.map((s) => {
                      const netas = contarFilhas(s, concluida);
                      const abaixo = descendentes(s);
                      return {
                        id: s.id,
                        number: s.number,
                        title: s.title ?? "(sem título)",
                        stageName: s.stage.name,
                        stageColor: s.stage.color,
                        isTerminal: s.stage.isTerminal,
                        stageType: s.stage.type,
                        filhasConcluidas: netas.concluidas,
                        filhasTotal: netas.total,
                        abaixo: abaixo.length,
                        abertasAbaixo: abaixo.filter((n) => !concluida(n)).length,
                      };
                    })}
                    createAction={createSubtaskAction}
                    deleteAction={deleteSubtaskAction}
                    concluirAction={concluirTarefa}
                    reabrirAction={reabrirTarefa}
                  />
                </DetailSection>
              )}

              {(relatedItems.length > 0 || canAct) && (
                <DetailSection
                  itemId={itemId}
                  secao="relacionadas"
                  title="Atividades relacionadas"
                  temConteudo={relatedItems.length > 0}
                  podeAdicionar={canAct}
                  summary={relatedItems.length > 0 ? relatedItems.length : undefined}
                >
                  <LinkedItemsSection
                    canAct={canAct}
                    basePath={basePath}
                    links={relatedItems.map((r) => ({ id: r.id, number: r.number, name: nameFor(r) }))}
                    candidates={taskCandidates}
                    createAction={createLinkAction}
                    deleteAction={deleteLinkAction}
                  />
                </DetailSection>
              )}

              {(checklistItems.length > 0 || canAct) && (
                <DetailSection
                  itemId={itemId}
                  secao="checklist"
                  title="Checklist"
                  temConteudo={checklistItems.length > 0}
                  podeAdicionar={canAct}
                  summary={
                    checklistItems.length > 0
                      ? `${checklistItems.filter((c) => c.done).length}/${checklistItems.length}`
                      : undefined
                  }
                >
                  <ChecklistSection
                    canAct={canAct}
                    canDelete={canDelete}
                    items={checklistItems.map((c) => ({ id: c.id, text: c.text, done: c.done }))}
                    createAction={createChecklistAction}
                    toggleAction={toggleChecklistAction}
                    editAction={editChecklistAction}
                    deleteAction={deleteChecklistAction}
                    reorderAction={reorderChecklistAction}
                  />
                </DetailSection>
              )}

              {(documents.length > 0 || canAct) && (
                <DetailSection
                  itemId={itemId}
                  secao="anexos"
                  title="Anexos"
                  temConteudo={documents.length > 0}
                  podeAdicionar={canAct}
                  summary={documents.length > 0 ? documents.length : undefined}
                >
                  <TaskAttachmentsSection
                    entityId={itemId}
                    canUpload={canAct}
                    documents={documents.map((d) => ({
                      id: d.id,
                      fileName: d.fileName,
                      category: d.category,
                      sensitive: d.sensitive,
                      uploadedByName: d.uploadedBy.name,
                      uploadedByPhotoUrl: d.uploadedBy.photoUrl,
                      createdAtLabel: formatInstantDate(d.createdAt),
                      expiresAtLabel: d.expiresAt ? formatCalendarDate(d.expiresAt) : null,
                      expired: d.expiresAt != null && d.expiresAt < new Date(),
                    }))}
                  />
                </DetailSection>
              )}

              {timeEntries.length > 0 && (
                <DetailSection
                  itemId={itemId}
                  secao="horas"
                  title="Horas apontadas"
                  temConteudo
                  summary={duracaoDoLancamento(timeEntries.reduce((s, t) => s + t.minutes, 0))}
                >
                  <ListaDeHoras
                    linhas={timeEntries.map((t) => ({
                      id: t.id,
                      quem: t.user.name,
                      minutos: t.minutes,
                      dia: formatInstantDate(t.loggedOn),
                      diaDoCampo: campoDaData(t.loggedOn),
                      nota: t.note,
                      podeEditar: canAct && (t.userId === ctx.userId || canManage),
                      podeExcluir: canDelete,
                    }))}
                    editar={editTimeEntryAction}
                    excluir={deleteTimeEntryAction}
                  />
                </DetailSection>
              )}
            </div>
          </div>
          {/* A caixa dos comentários. Na página, no computador, ela tem a
              altura da coluna da esquerda (no mínimo 400px), e o feed dentro
              dela fica parado no alto enquanto a página rola, com teto na
              altura da tela (07/12/2026, Notion 07/12, ponto 2). No modal, a
              linha já tem a altura da janela e cada coluna rola por dentro.
              No celular, embaixo das seções, como antes. */}
          <div className={isModal ? "min-w-0" : "min-w-0 lg:contain-size lg:min-h-100"}>
            <ActivityFeed
              className={isModal ? undefined : "lg:sticky lg:top-6 lg:max-h-[var(--c41-teto-dos-comentarios)]"}
              items={feedItems}
              canAct={podeComentar}
              mentionUsers={mentionUsers}
              pipelineItemId={itemId}
              taskCandidates={taskCandidates}
              addNoteAction={addNoteAction}
              editAction={editNoteAction}
              deleteAction={deleteNoteAction}
              diretoria={diretoria}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
