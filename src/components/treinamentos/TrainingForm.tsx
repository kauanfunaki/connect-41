"use client";

import { useActionState } from "react";
import type { TrainingState } from "@/app/(app)/treinamentos/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Textarea } from "@/components/ui/Textarea";
import { FormFooter } from "@/components/ui/FormFooter";
import { Switch } from "@/components/ui/Switch";
import { Aviso } from "@/components/ui/Aviso";

export type TrainingDefaultValues = {
  id?: string;
  name?: string;
  description?: string;
  workloadHours?: string;
  validityMonths?: number;
  active?: boolean;
};

type Props = {
  action: (prev: TrainingState, form: FormData) => Promise<TrainingState>;
  cancelHref: string;
  defaultValues?: TrainingDefaultValues;
};

export function TrainingForm({ action, cancelHref, defaultValues }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-6">
      {defaultValues?.id && <input type="hidden" name="id" value={defaultValues.id} />}

      {state?.error && (
        <Aviso>
          {state.error}
        </Aviso>
      )}

      <CampoForm label="Nome do treinamento" htmlFor="name" required>
        <Input id="name" name="name" type="text" required defaultValue={defaultValues?.name ?? ""} />
      </CampoForm>

      <CampoForm label="Descrição" htmlFor="description">
        <Textarea id="description" name="description" rows={3} defaultValue={defaultValues?.description ?? ""} />
      </CampoForm>

      {/* Horas e meses lado a lado, no campo de número com o sufixo (09/12/2026,
          MEL-1280): a carga horária era o `Input type=number` e a grade tinha
          largura fixa. A validade diz o que é vazio. */}
      <FieldGrid columns="sm:grid-cols-2">
        <CampoForm label="Carga horária" htmlFor="workloadHours">
          <CampoNumero id="workloadHours" name="workloadHours" min={0} step={0.5} defaultValue={defaultValues?.workloadHours ?? ""} suffix="h" />
        </CampoForm>
        <CampoForm label="Validade" htmlFor="validityMonths" dica="Quanto tempo o treinamento vale depois da turma. Vazio ou 0: não vence.">
          <CampoNumero id="validityMonths" name="validityMonths" min={0} defaultValue={defaultValues?.validityMonths ?? ""} suffix="meses" />
        </CampoForm>
      </FieldGrid>

      {/* O "Ativo" (Training.active) existia no banco sem tela (09/12/2026,
          MEL-1280): o inativo sai do Catálogo e fica na situação "Inativos". */}
      {defaultValues?.id && (
        <Switch name="active" value="1" valorDesligado="0" defaultChecked={defaultValues.active ?? true} rotulo="Ativo" />
      )}

      <FormFooter cancelHref={cancelHref} pending={isPending} />
    </form>
  );
}
