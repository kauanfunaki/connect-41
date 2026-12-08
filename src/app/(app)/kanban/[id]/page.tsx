import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { carregarQuadro, type ItemDoQuadro } from "@/lib/kanban/carregarQuadro";
import { lerLimiteDeConcluidas } from "@/lib/kanban/concluidasDoQuadro";
import { getSectorMaps } from "@/lib/sectors";
import { BoardView } from "@/components/kanban/BoardView";
import { visaoDoSetor } from "@/lib/kanban/visaoDoQuadro";
import { AbrirCartaoDoEndereco } from "@/components/kanban/AbrirCartaoDoEndereco";
import { SeloAutomatico } from "@/components/kanban/SeloAutomatico";
import { BotaoNovaTarefa } from "@/components/kanban/NovaTarefaModal";
import { carregarNovaTarefa } from "@/lib/kanban/novaTarefaServidor";
import { criarTarefaPeloModal, escreverDescricaoComCeci, excluirModeloDeTarefa, salvarModeloDeTarefa } from "@/app/(app)/kanban/nova-tarefa-actions";
import { ConfigurarQuadro } from "@/components/kanban/ConfigurarQuadro";
import { PageContainer } from "@/components/shared/PageContainer";
import { buscarEntidades } from "@/app/(app)/busca-actions";
import { moverItem, reposicionarItem, duplicarPipeline, renomearEstagio, atualizarEstagios, criarTarefaRapida, criarSubtarefa, atualizarPrioridadeResponsavel, concluirTarefa, reabrirTarefa, excluirItem } from "../actions";
import { contarFilhas, montarArvore, type NoDaArvore } from "@/lib/kanban/subatividades";
import type { SubtaskRow } from "@/components/kanban/TaskListView";
import { getAuthContext, podeExcluir } from "@/lib/auth/context";
import { poderesNaLista } from "@/lib/kanban/permissaoDoEspacoServidor";
import { accessiblePipelineWhere, scopedCompanyWhere, scopedPersonWhere } from "@/lib/auth/scope";

function daysSince(d: Date): number {
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
}

export default async function KanbanBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ concluidas?: string | string[]; abrir?: string | string[] }>;
}) {
  const { id } = await params;
  const busca = await searchParams;
  const limiteDeConcluidas = lerLimiteDeConcluidas(busca.concluidas);
  // `?abrir=tarefa-77`: a lista abre com o cartão por cima (o "Ver no quadro"
  // do processo, 27/11/2026). Só o formato do endereço curto ou de um uuid.
  const abrir = typeof busca.abrir === "string" && /^[A-Za-z0-9-]{1,64}$/.test(busca.abrir) ? busca.abrir : null;
  const ctx = await getAuthContext();

  const prisma = getPrisma();
  // Só o que a tela mostra (10/11/2026): abertos inteiros, das colunas
  // concluídas as mais recentes, subatividades só abaixo do que veio — ver
  // `carregarQuadro`. A árvore se monta aqui embaixo, como desde 06/11/2026.
  const quadro = await carregarQuadro({
    tenantId: ctx.tenantId,
    where: { id, ...accessiblePipelineWhere(ctx) },
    limiteDeConcluidas,
  });

  if (!quadro) notFound();
  const { pipeline, itens: carregados, concluidas, ultimaMudancaDeEtapa, ultimaAtividade, criador } = quadro;

  // Criar, mover e editar: quem edita no espaço da lista (05/11/2026).
  const canAddItem = (await poderesNaLista(ctx, pipeline)).editar;
  // Excluir card e tirar coluna: só o administrador (13/10/2026).
  const canDelete = podeExcluir(ctx);
  // O modal "Nova tarefa" (02/12/2026, funcionalidade-954): só para quem cria.
  const novaTarefa = canAddItem ? await carregarNovaTarefa(ctx, pipeline) : null;
  const { labels: sectorLabels } = await getSectorMaps(ctx.tenantId);
  // A visão em que o quadro abre é do setor (02/12/2026, melhoria-953).
  const visao = visaoDoSetor(
    (await prisma.sector.findUnique({ where: { tenantId_code: { tenantId: ctx.tenantId, code: pipeline.sectorCode } }, select: { boardView: true } }))?.boardView,
  );

  // O "Duplicar" escolhe a empresa ou pessoa buscando no servidor (13/11/2026,
  // melhoria-662): a página trazia todas, num <select> no HTML de todo quadro.
  // Aqui só se sabe se há alguma para oferecer o botão.
  const temEntidades =
    pipeline.entityType === "COMPANY"
      ? (await prisma.company.count({ where: await scopedCompanyWhere(ctx) })) > 0
      : (await prisma.person.count({ where: await scopedPersonWhere(ctx) })) > 0;

  // Resolve nomes das entidades (Company ou Person) referenciadas pelos itens
  // — nem todo item tem entidade (tarefa sem empresa/pessoa associada).
  // A subatividade herda a empresa/pessoa do pai: sem repetir o id na busca.
  const entityIds = [...new Set(carregados.map((i) => i.entityId).filter((v): v is string => v != null))];
  const entityNames: Record<string, string> = {};

  if (entityIds.length > 0) {
    if (pipeline.entityType === "COMPANY") {
      const companies = await prisma.company.findMany({
        where: { id: { in: entityIds }, tenantId: ctx.tenantId },
        select: { id: true, name: true },
      });
      companies.forEach((c) => (entityNames[c.id] = c.name));
    } else {
      const people = await prisma.person.findMany({
        where: { id: { in: entityIds }, tenantId: ctx.tenantId },
        select: { id: true, name: true },
      });
      people.forEach((p) => (entityNames[p.id] = p.name));
    }
  }

  type No = NoDaArvore<ItemDoQuadro>;
  const nomeDe = (i: No) => i.title ?? (i.entityId ? entityNames[i.entityId] : null) ?? "(sem título)";
  // A subatividade, em qualquer nível, com as filhas dela já dentro.
  const subatividade = (s: No): SubtaskRow => ({
    id: s.id,
    // O número: o card abre pelo endereço curto, tarefa-77 (10/11/2026).
    number: s.number,
    stageId: s.stageId,
    entityName: nomeDe(s),
    stageName: s.stage.name,
    isTerminal: s.stage.isTerminal,
    priority: s.priority,
    dueDate: s.dueDate ? s.dueDate.toISOString() : null,
    recurring: s.recurring,
    tags: s.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
    assignees: s.assignees.map((a) => ({ id: a.user.id, name: a.user.name, photoUrl: a.user.photoUrl, priority: a.priority })),
    subtasks: s.filhas.map(subatividade),
  });
  const items = montarArvore(carregados).map((i) => {
    // O "x/y" do card do Kanban: as filhas diretas, como o contador da Lista.
    const filhas = contarFilhas(i, (f) => f.stage.isTerminal);
    return {
      id: i.id,
      number: i.number,
      stageId: i.stageId,
      entityName: nomeDe(i),
      priority: i.priority,
      // O cartão de processo mostra o prazo combinado do processo, lido na hora
      // (27/11/2026): copiado, viraria um segundo alerta do mesmo trabalho.
      dueDate: i.processo ? (i.processo.dueAt?.toISOString() ?? null) : i.dueDate ? i.dueDate.toISOString() : null,
      tags: i.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
      assignees: i.assignees.map((a) => ({ id: a.user.id, name: a.user.name, photoUrl: a.user.photoUrl, priority: a.priority })),
      recurring: i.recurring,
      processo: i.processo ? { numero: i.processo.number, corDoTipo: i.processo.type.color } : null,
      daysInStage: daysSince(ultimaMudancaDeEtapa[i.id] ?? i.createdAt),
      lastActivity: ultimaAtividade[i.id] ?? null,
      description: i.description,
      creator: criador[i.id] ?? null,
      subtaskTotal: filhas.total,
      subtaskDone: filhas.concluidas,
      subtasks: i.filhas.map(subatividade),
      coverColor: i.coverColor,
    };
  });

  // Os estágios como o "Editar estágios" e o "Adicionar estágio" os gravam.
  const estagiosParaEditar = pipeline.stages.map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color ?? "#586577",
    type: s.isTerminal ? ("DONE" as const) : s.type === "DONE" ? ("NOT_STARTED" as const) : s.type,
  }));
  const salvarEstagios = atualizarEstagios.bind(null, id);
  const acoesDaNovaTarefa = {
    criar: criarTarefaPeloModal,
    escreverComCeci: escreverDescricaoComCeci,
    salvarModelo: salvarModeloDeTarefa,
    excluirModelo: excluirModeloDeTarefa,
    buscarEntidades,
  };

  return (
    <PageContainer className="h-full flex flex-col">
      {/* A trilha pelo `Breadcrumb` compartilhado (07/10/2026) — era escrita à
          mão. Ele já quebra linha: com setor, espaço, pasta e lista, a trilha
          estourava a largura no celular. */}
      <Breadcrumb
        className="mb-1!"
        items={[
          { label: sectorLabels[pipeline.sectorCode] ?? pipeline.sectorCode, href: `/setor/${pipeline.sectorCode}` },
          { label: pipeline.space.name, href: `/setor/${pipeline.sectorCode}/espacos/${pipeline.space.id}`, truncate: true },
          ...(pipeline.folder
            ? [{ label: pipeline.folder.name, href: `/setor/${pipeline.sectorCode}/pastas/${pipeline.folder.id}`, truncate: true }]
            : []),
          { label: pipeline.name },
        ]}
      />

      <AbrirCartaoDoEndereco basePath={`/kanban/${id}`} segmento={abrir} />

      <div className="flex-1 min-h-0">
        <BoardView
          pipelineId={id}
          basePath={`/kanban/${id}`}
          visao={visao}
          stages={pipeline.stages.map((s) => ({ id: s.id, name: s.name, color: s.color, isTerminal: s.isTerminal, type: s.type }))}
          items={items}
          concluidas={concluidas}
          limiteDeConcluidas={limiteDeConcluidas}
          canAct={canAddItem}
          moveAction={moverItem}
          repositionAction={reposicionarItem}
          renameStageAction={renomearEstagio.bind(null, id)}
          createTaskAction={criarTarefaRapida.bind(null, id)}
          createSubtaskAction={criarSubtarefa}
          priorityAction={atualizarPrioridadeResponsavel.bind(null, id)}
          concluirAction={concluirTarefa}
          reabrirAction={reabrirTarefa}
          deleteAction={canDelete ? excluirItem.bind(null, id) : undefined}
          // O cabeçalho numa linha só, com a busca (04/12/2026, MEL-1048): sem o
          // rótulo do espaço; o selo da lista automática vai ao lado do nome.
          titulo={
            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
              {pipeline.name}
              {pipeline.systemKey && <SeloAutomatico />}
            </span>
          }
          acoes={
            canAddItem ? (
              <>
                {/* "Editar estágios" e "Duplicar" num botão só (04/12/2026). */}
                <ConfigurarQuadro
                  estagios={{ initialStages: estagiosParaEditar, action: salvarEstagios, podeExcluirColuna: canDelete }}
                  duplicar={
                    temEntidades
                      ? {
                          action: duplicarPipeline.bind(null, id),
                          entityType: pipeline.entityType === "COMPANY" ? "COMPANY" : "PERSON",
                          buscar: buscarEntidades,
                          entityLabel: pipeline.entityType === "COMPANY" ? "Empresa" : "Colaborador",
                          defaultName: `${pipeline.name} — cópia`,
                        }
                      : null
                  }
                />
                {/* Em modal no modelo do ClickUp (02/12/2026, funcionalidade-954); o
                    campo em linha das colunas segue para o cadastro rápido. */}
                {novaTarefa && <BotaoNovaTarefa size="sm" contexto={novaTarefa} acoes={acoesDaNovaTarefa} />}
              </>
            ) : undefined
          }
          novaTarefa={novaTarefa ? { contexto: novaTarefa, acoes: acoesDaNovaTarefa } : null}
          novoEstagio={canAddItem ? { estagios: estagiosParaEditar, salvar: salvarEstagios } : null}
        />
      </div>
    </PageContainer>
  );
}
