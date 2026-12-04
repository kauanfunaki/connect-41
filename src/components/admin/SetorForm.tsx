"use client";

import { useActionState, useState } from "react";
import type { SetorState } from "@/app/(app)/admin/setores/actions";
import { PALETA_DO_CONNECT, SeletorDeCor } from "@/components/ui/SeletorDeCor";
import { SimboloDoSetor } from "@/components/shared/SimboloDoSetor";
import { SeletorDeIconeDoSetor } from "@/components/admin/SeletorDeIconeDoSetor";
import { iconeDoSetor } from "@/lib/setores/iconeDoSetor";
import { AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";

export type SetorDefaultValues = {
  id?: string;
  code?: string;
  label?: string;
  color?: string;
  /** O ícone do símbolo (04/12/2026, MEL-1061); nulo = o padrão do código. */
  icon?: string | null;
  active?: boolean;
  order?: number;
  companyFocus?: boolean | null;
};

type Props = {
  action: (prev: SetorState, form: FormData) => Promise<SetorState>;
  cancelHref: string;
  defaultValues?: SetorDefaultValues;
  /** As telas deste setor seguem a empresa em foco (`setoresDoFoco`). */
  focoDisponivel?: boolean;
};

export function SetorForm({ action, cancelHref, defaultValues, focoDisponivel = false }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);
  const isEdit = Boolean(defaultValues?.id);
  // Cor e ícone controlados: a prévia do símbolo muda junto.
  const [cor, setCor] = useState(defaultValues?.color ?? PALETA_DO_CONNECT[0]);
  const [icone, setIcone] = useState(() => iconeDoSetor({ code: defaultValues?.code ?? "", icon: defaultValues?.icon }));

  return (
    <form action={formAction} className="space-y-6">
      {defaultValues?.id && <input type="hidden" name="id" value={defaultValues.id} />}

      {state?.error && (
        <Aviso>
          {state.error}
        </Aviso>
      )}

      {/* O código interno do setor (o slug) não aparece: não se edita e não diz
          nada a quem usa (Ajustes de 27/10/2026). */}
      <CampoForm label="Nome do setor" htmlFor="label" required>
        <Input
          id="label"
          name="label"
          type="text"
          required
          defaultValue={defaultValues?.label ?? ""}
          placeholder="Ex: Trabalhista, Marketing…"
        />
      </CampoForm>

      {/* O símbolo do setor (04/12/2026, MEL-1061, ponto 16 · A): a cor e o
          ícone escolhidos juntos, com a prévia ao lado. Setor novo começa
          com o ícone genérico. */}
      <div className="flex items-start gap-4">
        <div>
          <p className="text-label font-medium text-fg mb-1.5">Símbolo</p>
          <SimboloDoSetor icone={icone} cor={cor} tamanho="xl" />
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <fieldset>
            <legend className="text-label font-medium text-fg mb-1.5">Cor</legend>
            <SeletorDeCor name="color" valor={cor} onChange={setCor} corLivre={false} aria-label="Cor do setor" />
          </fieldset>
          <fieldset>
            <legend className="text-label font-medium text-fg mb-1.5">Ícone</legend>
            <SeletorDeIconeDoSetor name="icon" valor={icone} onChange={setIcone} />
          </fieldset>
        </div>
      </div>

      {/* Ordem é um número de um ou dois dígitos: coluna estreita. A caixa de
          "ativo" dispensa o rótulo "Status" em cima — o dela já diz tudo. */}
      {isEdit && (
        <FieldGrid columns="sm:grid-cols-[8rem_minmax(0,1fr)]">
          <CampoForm label="Ordem" htmlFor="order">
            <Input
              id="order"
              name="order"
              type="number"
              defaultValue={defaultValues?.order ?? 0}
            />
          </CampoForm>
          <AlinhadoAoCampo>
            <Checkbox
              id="active"
              name="active"
              defaultChecked={defaultValues?.active ?? true}
              label="Setor ativo"
            />
          </AlinhadoAoCampo>
        </FieldGrid>
      )}

      {/* A chave do foco (29/10/2026): sempre à vista, desabilitada com o
          motivo onde as telas do setor ainda não seguem a empresa. */}
      {isEdit && (
        <Checkbox
          id="companyFocus"
          name="companyFocus"
          defaultChecked={focoDisponivel && defaultValues?.companyFocus !== false}
          disabled={!focoDisponivel}
          label="Trabalhar numa empresa por vez"
          // Embaixo, só o motivo da trava; o que a opção faz está no artigo de ajuda (17/11/2026, melhoria-707).
          helper={focoDisponivel ? undefined : "As telas deste setor não mostram uma empresa por vez: a faixa da empresa não aparece nelas."}
        />
      )}

      <FormFooter
        pending={isPending}
        cancelHref={cancelHref}
      />
    </form>
  );
}
