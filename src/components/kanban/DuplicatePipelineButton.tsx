"use client";

import { useActionState, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import type { PipelineState } from "@/app/(app)/kanban/actions";
import { FormFooter } from "@/components/ui/FormFooter";

type Tipo = "COMPANY" | "PERSON";

type Props = {
  action: (prev: PipelineState, form: FormData) => Promise<PipelineState>;
  /** De que tipo é a entidade do quadro; a busca é nesse tipo. */
  entityType: Tipo;
  /**
   * A busca no servidor (13/11/2026, melhoria-662): era um `<select>` com
   * todas as empresas ou pessoas do escritório no HTML de todo quadro.
   */
  buscar: (tipo: Tipo, termo: string, incluir: string[]) => Promise<{ opcoes: Opcao[]; incluidas: Opcao[] }>;
  entityLabel: string; // "Empresa" ou "Colaborador"
  defaultName: string;
  aberto: boolean;
  aoFechar: () => void;
};

// Duplica o Pipeline inteiro (estágios + tarefas + subtarefas + checklist)
// pra outra empresa/pessoa — usado pra transformar um kanban template (ex.
// "Implantação - Cliente Novo") num processo real por cliente, sem recriar
// tudo manualmente a cada novo cliente.
//
// Era o botão "Duplicar" com o formulário pendurado nele; desde 04/12/2026
// (MEL-1048) é um item do Configurar do quadro e abre nesta janela.
export function DuplicarQuadroModal({ action, entityType, buscar, entityLabel, defaultName, aberto, aoFechar }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);
  // O botão espera a escolha: o campo de busca não é um <select required>.
  const [entityId, setEntityId] = useState("");

  return (
    <Modal open={aberto} onClose={aoFechar} title="Duplicar" maxWidth="max-w-md">
      <form action={formAction} className="space-y-3">
        <p className="text-helper text-fg-muted">
          Cria uma tarefa nova com os mesmos estágios, atividades, subatividades e checklist — prazos e responsáveis ficam em branco.
        </p>
        <CampoForm label="Nome da nova tarefa" htmlFor="dup-name" required>
          <Input id="dup-name" name="name" required defaultValue={defaultName} />
        </CampoForm>
        <CampoForm label={entityLabel} htmlFor="dup-entity" required>
          <EscolhaComBusca
            id="dup-entity"
            name="entityId"
            opcoes={[]}
            buscar={(termo, incluir) => buscar(entityType, termo, incluir)}
            onChange={setEntityId}
            avatar
            required
            mensagemObrigatoria="Escolha na lista."
            placeholder={entityType === "COMPANY" ? "Digite o nome ou o CNPJ…" : "Digite o nome…"}
            lembrarRecentes={entityType === "COMPANY" ? "empresas" : undefined}
          />
        </CampoForm>
        <FormFooter
          pending={isPending}
          submitLabel="Duplicar"
          pendingLabel="Duplicando…"
          submitDisabled={!entityId}
          onCancel={aoFechar}
          erro={state?.error}
        />
      </form>
    </Modal>
  );
}
