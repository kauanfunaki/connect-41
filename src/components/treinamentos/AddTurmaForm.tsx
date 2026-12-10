"use client";

import { useActionState } from "react";
import type { TrainingClassState } from "@/app/(app)/treinamentos/[id]/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { FormFooter } from "@/components/ui/FormFooter";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";

type Acao = (prev: TrainingClassState, form: FormData) => Promise<TrainingClassState>;

/**
 * "+ Nova turma" na linha de título da lista Turmas (09/12/2026, MEL-1280,
 * D-TRE-4): a janela com Data, Turno e Instrutor e o rodapé padrão. Era um
 * formulário aberto no pé do cartão. Criada a turma, a action abre a turma.
 */
export function NovaTurma({ action }: { action: Acao }) {
  return (
    <JanelaDeCadastro rotulo="Nova turma" botao={{ variant: "secondary", size: "sm" }}>
      {(fechar) => <AddTurmaForm action={action} onCancelar={fechar} />}
    </JanelaDeCadastro>
  );
}

export function AddTurmaForm({ action, onCancelar }: { action: Acao; onCancelar: () => void }) {
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-4">
      <CampoForm label="Data" htmlFor="date" required>
        <CampoData id="date" name="date" required />
      </CampoForm>
      <FieldGrid columns="sm:grid-cols-2">
        <CampoForm label="Turno" htmlFor="shift">
          <Input id="shift" name="shift" type="text" maxLength={60} />
        </CampoForm>
        <CampoForm label="Instrutor" htmlFor="instructor">
          <Input id="instructor" name="instructor" type="text" maxLength={120} />
        </CampoForm>
      </FieldGrid>
      <FormFooter pending={isPending} pendingLabel="Criando…" submitLabel="Criar turma" onCancel={onCancelar} erro={state?.error} />
    </form>
  );
}
