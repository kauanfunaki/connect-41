"use client";

import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { useActionState } from "react";
import { Textarea } from "@/components/ui/Textarea";
import { CampoForm as Field } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { AttendeePicker } from "@/components/shared/AttendeePicker";
import { Select } from "@/components/ui/Select";
import type { PipelineState } from "@/app/(app)/kanban/actions";
import type { PipelineEntityType } from "@/generated/prisma/enums";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";

type TagOption = { id: string; name: string; color: string };
type UserOption = { id: string; name: string };

type Props = {
  action: (prev: PipelineState, form: FormData) => Promise<PipelineState>;
  pipelineId: string;
  entityType: PipelineEntityType;
  /** Empresas (`opcoesDeEmpresa`) ou pessoas, já como opções do seletor com busca. */
  entities: Opcao[];
  tags?: TagOption[];
  sectorUsers?: UserOption[];
  cancelHref: string;
  stages: { id: string; name: string }[];
  initialStageId?: string;
  emModal?: boolean;
};

export function ItemForm({ action, pipelineId, entityType, entities, tags = [], sectorUsers = [], cancelHref, stages, initialStageId, emModal = false }: Props) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="pipelineId" value={pipelineId} />
      <input type="hidden" name="entityType" value={entityType} />

      {state?.error && (
        <Aviso>
          {state.error}
        </Aviso>
      )}

      <Field label="Título da atividade" htmlFor="title" dica="Informe um título ou selecione uma empresa ou um colaborador.">
        <Input id="title" name="title" autoFocus placeholder="Ex.: Conferir documentos" />
      </Field>
      <Field label="Estágio" htmlFor="stageId" required>
        <Select id="stageId" name="stageId" defaultValue={initialStageId ?? stages[0]?.id} required>
          {stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
        </Select>
      </Field>
      {/* Com busca, logo e recentes (15/10/2026): era um <select> com todas as
          empresas (ou pessoas) do escopo. */}
      <Field label={entityType === "COMPANY" ? "Empresa" : "Colaborador"} htmlFor="entityId">
        <EscolhaComBusca
          id="entityId"
          name="entityId"
          opcoes={entities}
          avatar
          vazioLabel="Nenhuma"
          placeholder={entityType === "COMPANY" ? "Digite o nome ou o CNPJ…" : "Digite o nome…"}
          lembrarRecentes={entityType === "COMPANY" ? "empresas" : undefined}
        />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Prazo" htmlFor="dueDate">
          <CampoData id="dueDate" name="dueDate" />
        </Field>
        <Field label="Prioridade" htmlFor="priority">
          <Select id="priority" name="priority" defaultValue="0">
            <option value="0">Sem prioridade</option>
            <option value="1">Alta</option>
            <option value="2">Urgente</option>
          </Select>
        </Field>
      </div>

      <Field label="Descrição" htmlFor="description">
        <Textarea
          id="description"
          name="description"
          rows={3}
          placeholder="Adicione uma descrição para esta atividade…"
        />
      </Field>

      {tags.length > 0 && (
        // Grupo com título no estilo do rótulo de campo (era um <p> de 12px).
        <fieldset className="min-w-0">
          <legend className="text-label font-medium text-fg mb-1.5">Tags</legend>
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <label
                key={t.id}
                className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border text-fs-2 text-fg-secondary has-checked:border-transparent has-checked:text-fg transition-colors"
                style={{ background: "transparent" }}
              >
                <input type="checkbox" name="tags" value={t.id} className="sr-only peer" />
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: t.color }}
                />
                {t.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {/* Pesquisável, e não uma parede de checkbox: com centenas de pessoas na
          plataforma, achar uma no meio da lista deixa de ser possível. O painel
          de detalhe da tarefa já resolvia isto com busca; criar a tarefa —
          que é o caminho mais percorrido — tinha ficado para trás.

          `AttendeePicker` emite um `<input type="hidden" name="assignees">` por
          escolhido, então a action segue lendo `form.getAll("assignees")` sem
          saber que o controle mudou. */}
      {sectorUsers.length > 0 && (
        <AttendeePicker users={sectorUsers} name="assignees" label="Responsáveis" />
      )}

      {/* Rodapé no padrão dos formulários (30/09): Cancelar à esquerda do
          primário, os dois à direita, com o divisor em cima. Estava ao
          contrário e alinhado à esquerda. */}
      <FormFooter
        pending={isPending}
        pendingLabel="Criando…"
        submitLabel="Criar atividade"
        cancelHref={emModal ? undefined : cancelHref}
        onCancel={emModal ? () => router.back() : undefined}
      />
    </form>
  );
}
