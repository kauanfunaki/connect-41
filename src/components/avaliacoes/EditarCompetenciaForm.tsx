"use client";

import { useActionState } from "react";
import type { CompetencyState } from "@/app/(app)/avaliacoes/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { FormFooter } from "@/components/ui/FormFooter";

/** "Ainda não usada", "1 avaliação", "18 avaliações". */
export function usoDaCompetencia(usos: number) {
  if (usos === 0) return "Ainda não usada";
  return `${usos} avaliaç${usos === 1 ? "ão" : "ões"}`;
}

/**
 * Editar a competência numa janela (09/12/2026, MEL-1280, D-AVA-3): a linha da
 * tabela abre a janela, com o interruptor "Ativa" — `Competency.active`
 * existia e a grade do ciclo só usa as ativas, mas não havia como desativar.
 * Era a edição dentro da própria linha. Salvo, a action volta para a lista.
 */
export function EditarCompetenciaForm({
  action,
  competencia,
  cancelHref,
}: {
  action: (prev: CompetencyState, form: FormData) => Promise<CompetencyState>;
  competencia: { id: string; name: string; description: string | null; active: boolean };
  cancelHref: string;
}) {
  const [state, formAction, isPending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="id" value={competencia.id} />
      <CampoForm label="Nome da competência" htmlFor="competencia-nome" required>
        <Input id="competencia-nome" name="name" type="text" required defaultValue={competencia.name} />
      </CampoForm>
      <CampoForm label="Descrição" htmlFor="competencia-descricao">
        <Input id="competencia-descricao" name="description" type="text" defaultValue={competencia.description ?? ""} />
      </CampoForm>
      <CampoForm label="Situação" htmlFor="competencia-ativa" helper="A inativa sai da grade dos ciclos; as notas já dadas continuam.">
        <Switch id="competencia-ativa" name="active" value="1" valorDesligado="0" defaultChecked={competencia.active} rotulo="Ativa" />
      </CampoForm>
      <FormFooter pending={isPending} cancelHref={cancelHref} erro={state?.error} />
    </form>
  );
}
