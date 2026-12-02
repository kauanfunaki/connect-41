"use client";

import { useActionState } from "react";
import type { TenantState } from "@/app/(app)/admin/tenant/actions";
import { AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";

type Props = {
  action: (prev: TenantState, form: FormData) => Promise<TenantState>;
  /** Os planos cadastrados em Planos (só chegam para o Super Admin). */
  planos: { id: string; nome: string; ativo: boolean }[];
  /** O plano da assinatura do escritório; null sem assinatura. */
  planId: string | null;
  active: boolean;
};

/**
 * O plano e a situação do workspace, na seção Assinatura da Empresa (Ajustes
 * Gerais 6B, 02/12/2026) — só o Super Admin. Saiu do formulário de dados do
 * escritório, que virou a janela do lápis na capa.
 */
export function AssinaturaDoTenantForm({ action, planos, planId, active }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-5">
      {state && "error" in state && <Aviso>{state.error}</Aviso>}
      {state && "success" in state && <Aviso tom="sucesso">Assinatura atualizada.</Aviso>}

      <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_14rem]">
        {/* O plano é um dos de Planos e vai para a assinatura (02/12/2026,
            MEL-944): era texto livre, que não mudava a cobrança nem os módulos. */}
        <CampoForm
          label="Plano"
          htmlFor="planId"
          dica="O plano da assinatura do escritório, um dos cadastrados em Planos. Sem assinatura, ela é criada ao salvar."
        >
          <Select id="planId" name="planId" defaultValue={planId ?? ""}>
            {/* Assinatura não se apaga por aqui: o "Sem plano" só aparece enquanto não há uma. */}
            {!planId && <option value="">Sem plano</option>}
            {planos
              .filter((p) => p.ativo)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            {/* Inativo numa seção própria, como no seletor de Assinaturas. */}
            {planos.some((p) => !p.ativo) && (
              <optgroup label="Inativos">
                {planos
                  .filter((p) => !p.ativo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </optgroup>
            )}
          </Select>
        </CampoForm>
        <AlinhadoAoCampo>
          <Checkbox id="active" name="active" defaultChecked={active} label="Workspace ativo" />
        </AlinhadoAoCampo>
      </FieldGrid>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <Button type="submit" loading={isPending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
