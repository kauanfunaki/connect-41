"use client";

import { useActionState } from "react";
import type { EstadoDaAvaliacao } from "@/app/(app)/avaliacoes/[id]/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { CampoData } from "@/components/ui/CampoData";
import { FormFooter } from "@/components/ui/FormFooter";

/**
 * O que a avaliação tem além das notas — observações, plano de
 * desenvolvimento e prazo de melhoria —, no painel ao lado da grade do ciclo
 * (09/12/2026, MEL-1280, D-AVA-1). As notas se dão na grade; era tudo numa
 * página própria por pessoa. Salvo, volta para a grade com os filtros.
 */
export function DesenvolvimentoDaAvaliacaoForm({
  action,
  voltar,
  defaultValues,
}: {
  action: (prev: EstadoDaAvaliacao, form: FormData) => Promise<EstadoDaAvaliacao>;
  voltar: string;
  defaultValues: { notes?: string; developmentPlan?: string; improvementDeadline?: string };
}) {
  const [state, formAction, isPending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="voltar" value={voltar} />
      <CampoForm label="Observações" htmlFor="notes">
        <Textarea id="notes" name="notes" rows={4} defaultValue={defaultValues.notes ?? ""} />
      </CampoForm>
      <CampoForm label="Plano de desenvolvimento" htmlFor="developmentPlan">
        <Textarea id="developmentPlan" name="developmentPlan" rows={4} defaultValue={defaultValues.developmentPlan ?? ""} />
      </CampoForm>
      <CampoForm label="Prazo de melhoria" htmlFor="improvementDeadline">
        <CampoData id="improvementDeadline" name="improvementDeadline" defaultValue={defaultValues.improvementDeadline ?? ""} />
      </CampoForm>
      <FormFooter cancelHref={voltar} pending={isPending} submitLabel="Salvar" erro={state?.error} />
    </form>
  );
}
