"use client";

import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { TaskListView, type SubtaskRow, type TaskRow, type StageOption } from "@/components/kanban/TaskListView";
import { Select } from "@/components/ui/Select";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FilterButton, FilterButtonSection } from "@/components/ui/FilterButton";
import { nivelDaTarefa, rotuloDaPrioridade } from "@/lib/prioridade";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatarNumero } from "@/lib/format";
import { temMaisConcluidas, type ResumoDaConcluida } from "@/lib/kanban/concluidasDoQuadro";
import { VerMaisConcluidas, enderecoComMaisConcluidas } from "@/components/kanban/VerMaisConcluidas";
import type { VisaoDoQuadro } from "@/lib/kanban/visaoDoQuadro";

type Item = TaskRow & {
  tags?: { id: string; name: string; color: string }[];
  daysInStage?: number;
  lastActivity?: string | null;
  description?: string | null;
  creator?: { id: string; name: string } | null;
  subtaskTotal?: number;
  subtaskDone?: number;
  /** A capa do cartão no Kanban (27/11/2026, funcionalidade-845). */
  coverColor?: string | null;
};

type Props = {
  pipelineId: string;
  basePath: string;
  /**
   * Lista ou Kanban, escolhida pelo setor (02/12/2026, melhoria-953). O botão
   * de troca saiu daqui: era estado do navegador e sempre começava em Lista.
   */
  visao: VisaoDoQuadro;
  stages: StageOption[];
  items: Item[];
  /** Por coluna concluída, o total e quantas vieram — a página traz só as mais recentes (10/11/2026). */
  concluidas: Record<string, ResumoDaConcluida>;
  /** O `?concluidas=N` em vigor; o "Ver mais" pede o próximo passo. */
  limiteDeConcluidas: number;
  canAct: boolean;
  moveAction: (itemId: string, newStageId: string) => Promise<{ error: string } | void>;
  repositionAction: (itemId: string, alvoId: string) => Promise<{ error: string } | void>;
  renameStageAction: (stageId: string, name: string) => Promise<void>;
  createTaskAction: (stageId: string, title: string) => Promise<void>;
  /** O "+ Adicionar subatividade" de cada nível da Lista (06/11/2026). */
  createSubtaskAction: (parentItemId: string, title: string) => Promise<{ error: string } | void>;
  priorityAction: (itemId: string, userId: string, priority: number) => Promise<void>;
  concluirAction: (pipelineId: string, itemId: string, comSubatividades?: boolean) => Promise<{ error: string } | void>;
  reabrirAction: (pipelineId: string, itemId: string) => Promise<{ error: string } | void>;
  /** Só a visão de lista oferece excluir; o quadro Kanban continua sem. */
  deleteAction?: (itemId: string) => Promise<void>;
  /**
   * O cabeçalho numa linha só (04/12/2026, MEL-1048, exceção escrita em
   * `docs/DESIGN-SYSTEM-QUADRO.md`, só desta tela): o título, a busca, os
   * Filtros e as ações da tela (Configurar e Nova tarefa) — a busca é estado
   * daqui, então o cabeçalho também.
   */
  titulo: ReactNode;
  acoes?: ReactNode;
  /** O "Modelo" do pé de cada coluna do Kanban. */
  novaTarefa?: ComponentProps<typeof KanbanBoard>["novaTarefa"];
  /** A coluna "Adicionar estágio" depois da última, no Kanban. */
  novoEstagio?: ComponentProps<typeof KanbanBoard>["novoEstagio"];
};

// "0" é a tarefa sem prioridade — o jeito como ela nasce (05/11/2026); era "Normal".
// Os nomes vêm da escala única desde 05/12/2026 (MEL-1067).
const PRIORITY_LABEL: Record<string, string> = {
  "": "Toda prioridade",
  ...Object.fromEntries([0, 1, 2].map((p) => [String(p), rotuloDaPrioridade(nivelDaTarefa(p))])),
};
const DUE_FILTERS = [
  { value: "", label: "Todo prazo" },
  { value: "overdue", label: "Atrasadas" },
  { value: "today", label: "Vencem hoje" },
  { value: "none", label: "Sem prazo" },
];
const NO_ASSIGNEE = "__sem_responsavel__";

function isToday(d: Date): boolean {
  const now = new Date();
  return d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth() && d.getUTCDate() === now.getUTCDate();
}

function isOverdue(dueDate: string): boolean {
  return new Date(dueDate).getTime() < Date.now();
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ");
}

/** Os nomes de todas as subatividades abaixo, em qualquer nível — a busca acha a atividade por elas. */
function nomesAbaixo(item: { subtasks?: SubtaskRow[] }): string[] {
  return (item.subtasks ?? []).flatMap((s) => [s.entityName, ...nomesAbaixo(s)]);
}

export function BoardView({ pipelineId, basePath, visao, stages, items, concluidas, limiteDeConcluidas, canAct, moveAction, repositionAction, renameStageAction, createTaskAction, createSubtaskAction, priorityAction, concluirAction, reabrirAction, deleteAction, titulo, acoes, novaTarefa, novoEstagio }: Props) {
  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [creatorFilter, setCreatorFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [dueFilter, setDueFilter] = useState("");

  const allAssignees = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      for (const a of item.assignees ?? []) map.set(a.id, a.name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const allCreators = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      if (item.creator) map.set(item.creator.id, item.creator.name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const allTags = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const item of items) {
      for (const t of item.tags ?? []) map.set(t.id, { name: t.name, color: t.color });
    }
    return Array.from(map.entries()).map(([id, t]) => ({ id, ...t })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const haystack = [
          item.entityName,
          item.description ? stripHtml(item.description) : "",
          ...nomesAbaixo(item),
        ].join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (assigneeFilter === NO_ASSIGNEE && (item.assignees ?? []).length > 0) return false;
      if (assigneeFilter && assigneeFilter !== NO_ASSIGNEE && !(item.assignees ?? []).some((a) => a.id === assigneeFilter)) return false;
      if (creatorFilter && item.creator?.id !== creatorFilter) return false;
      if (tagFilter && !(item.tags ?? []).some((t) => t.id === tagFilter)) return false;
      if (priorityFilter && String(item.priority) !== priorityFilter) return false;
      if (dueFilter === "none" && item.dueDate) return false;
      if (dueFilter === "overdue" && !(item.dueDate && isOverdue(item.dueDate))) return false;
      if (dueFilter === "today" && !(item.dueDate && isToday(new Date(item.dueDate)))) return false;
      return true;
    });
  }, [items, search, assigneeFilter, creatorFilter, tagFilter, priorityFilter, dueFilter]);

  const activeFilterCount = [search, assigneeFilter, creatorFilter, tagFilter, priorityFilter, dueFilter].filter(Boolean).length;

  // O pé de cada coluna concluída: mais um passo de concluídas pela URL.
  const hrefDeMais = enderecoComMaisConcluidas(basePath, limiteDeConcluidas);
  const rodapeDaColuna = (stageId: string) =>
    temMaisConcluidas(concluidas[stageId]) ? <VerMaisConcluidas resumo={concluidas[stageId]} href={hrefDeMais} /> : null;
  // A busca e os filtros olham só o que veio: as concluídas antigas ficam fora.
  const concluidasForaDaTela = Object.values(concluidas).reduce((n, c) => n + Math.max(0, c.total - c.mostradas), 0);

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Título, busca, Filtros e ações numa linha só (04/12/2026, MEL-1048):
          sem a contagem de atividades (a coluna tem a dela) e sem o rótulo do
          espaço embaixo do título. Exceção só desta tela. */}
      <PageHeader
        title={titulo}
        action={
        <div className="flex flex-wrap items-center gap-2">
          {/* A caixa de busca do Connect, com o "limpar" próprio (15/10/2026).
              Placeholder sem o "Buscar" (02/12/2026, melhoria-977): com 25
              caracteres, era cortado nos 22 que cabem no w-56. */}
          <CampoDeBusca
            compact
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Título ou descrição"
            aria-label="Buscar atividade"
            className="w-56 max-w-full"
          />

          {/* Painel ancorado compartilhado (o mesmo de /empresas e /conversas).
              Antes era um botão próprio abrindo um Modal com as categorias em
              duas etapas — escolher "Responsável", só então ver o campo. Aqui os
              filtros são estado de cliente e aplicam na hora, então não há
              "Aplicar": mostrar todos de uma vez é estritamente melhor. */}
          <FilterButton activeCount={activeFilterCount - (search ? 1 : 0)} align="right" width={240}>
            <div className="space-y-3">
              {allAssignees.length > 0 && (
                <FilterButtonSection label="Responsável">
                  <Select compact aria-label="Responsável" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
                    <option value="">Todo responsável</option>
                    <option value={NO_ASSIGNEE}>Sem responsável</option>
                    {allAssignees.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </Select>
                </FilterButtonSection>
              )}

              {allCreators.length > 0 && (
                <FilterButtonSection label="Criador">
                  <Select compact aria-label="Criador" value={creatorFilter} onChange={(e) => setCreatorFilter(e.target.value)}>
                    <option value="">Todo criador</option>
                    {allCreators.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </FilterButtonSection>
              )}

              {allTags.length > 0 && (
                <FilterButtonSection label="Etiqueta">
                  <Select compact aria-label="Etiqueta" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                    <option value="">Toda etiqueta</option>
                    {allTags.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </Select>
                </FilterButtonSection>
              )}

              <FilterButtonSection label="Prioridade">
                <Select compact aria-label="Prioridade" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                  {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </FilterButtonSection>

              <FilterButtonSection label="Prazo">
                <Select compact aria-label="Prazo" value={dueFilter} onChange={(e) => setDueFilter(e.target.value)}>
                  {DUE_FILTERS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </Select>
              </FilterButtonSection>
            </div>
          </FilterButton>

          {/* Era texto solto (30/09): ação é botão, no desenho do "Limpar filtros
              das colunas" das tabelas. */}
          {activeFilterCount > 0 && (
            // `sm` (h-8), a altura da busca e do Filtros ao lado — era `xs`, um
            // degrau abaixo na mesma barra.
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => {
              setSearch(""); setAssigneeFilter(""); setCreatorFilter(""); setTagFilter(""); setPriorityFilter(""); setDueFilter("");
              }}
            >
              <X size={14} /> Limpar filtros
            </Button>
          )}
          {/* A separação entre a busca e o grupo Configurar / Nova tarefa,
              pedida sobre a alternativa A. */}
          {acoes && (
            <>
              <span aria-hidden className="mx-1 hidden h-6 border-l border-border sm:block" />
              <div className="flex items-center gap-2">{acoes}</div>
            </>
          )}
        </div>
        }
      />

      {activeFilterCount > 0 && concluidasForaDaTela > 0 && (
        <p className="text-fs-1 text-fg-muted mb-2 flex-shrink-0">
          A busca e os filtros olham só as concluídas mais recentes: {formatarNumero(concluidasForaDaTela, 0)}{" "}
          {concluidasForaDaTela === 1 ? "concluída mais antiga fica" : "concluídas mais antigas ficam"} de fora.
          {hrefDeMais && (
            <>
              {" "}
              <Link href={hrefDeMais} scroll={false} className="font-medium text-brand hover:underline">
                Ver mais concluídas
              </Link>
            </>
          )}
        </p>
      )}

      <div className="flex-1 min-h-0">
        {visao === "KANBAN" ? (
          <KanbanBoard
            pipelineId={pipelineId}
            basePath={basePath}
            stages={stages}
            items={filtered}
            moveAction={moveAction}
            criarTarefa={canAct ? createTaskAction : undefined}
            rodapeDaColuna={rodapeDaColuna}
            novaTarefa={novaTarefa}
            novoEstagio={novoEstagio}
          />
        ) : (
          <TaskListView
            basePath={basePath}
            pipelineId={pipelineId}
            stages={stages}
            items={filtered}
            canAct={canAct}
            renameStageAction={renameStageAction}
            createTaskAction={createTaskAction}
            priorityAction={priorityAction}
            moveAction={moveAction}
            repositionAction={repositionAction}
            concluirAction={concluirAction}
            reabrirAction={reabrirAction}
            createSubtaskAction={canAct ? createSubtaskAction : undefined}
            deleteAction={deleteAction}
            rodapeDoGrupo={rodapeDaColuna}
          />
        )}
      </div>
    </div>
  );
}
