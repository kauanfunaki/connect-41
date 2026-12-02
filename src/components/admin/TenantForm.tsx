"use client";

import { useActionState } from "react";
import type { TenantState } from "@/app/(app)/admin/tenant/actions";
import { AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Lock } from "lucide-react";

type Props = {
  action: (prev: TenantState, form: FormData) => Promise<TenantState>;
  isSuperAdmin: boolean;
  /** Os planos cadastrados em Planos (só chegam para o Super Admin). */
  planos: { id: string; nome: string; ativo: boolean }[];
  defaultValues: {
    name: string;
    cnpj?: string;
    slug: string;
    /** O plano da assinatura do escritório; null sem assinatura. */
    planId: string | null;
    active: boolean;
  };
};

export function TenantForm({ action, isSuperAdmin, planos, defaultValues }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-6">
      {state && "error" in state && state.error && (
        <Aviso>
          {state.error}
        </Aviso>
      )}
      {state && "success" in state && state.success && (
        <Aviso tom="sucesso">
          Dados atualizados.
        </Aviso>
      )}

      {/* CNPJ na largura dele (18 caracteres). O slug, que não se edita aqui,
          é uma linha de informação embaixo (escolha 1B, 20/10/2026): no campo
          desabilitado ele parecia um campo quebrado. */}
      <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_14rem]">
        <CampoForm label="Nome" htmlFor="name" required>
          <Input
            id="name"
            name="name"
            type="text"
            required
            defaultValue={defaultValues.name}
          />
        </CampoForm>
        <CampoForm label="CNPJ" htmlFor="cnpj">
          <Input
            id="cnpj"
            name="cnpj"
            type="text"
            defaultValue={defaultValues.cnpj ?? ""}
            placeholder="00.000.000/0000-00"
          />
        </CampoForm>
      </FieldGrid>
      {/* O código interno (slug) só interessa a quem administra a plataforma (Ajustes de 27/10/2026). */}
      {isSuperAdmin && (
        <p className="flex items-center gap-2 text-helper text-fg-muted">
          <Lock size={13} className="flex-shrink-0" aria-hidden />
          Código interno <span className="font-mono text-fg">{defaultValues.slug}</span> · não muda por aqui
        </p>
      )}

      {isSuperAdmin && (
        <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_14rem]" className="border-t border-border pt-4">
          {/* O plano é um dos de Planos e vai para a assinatura (02/12/2026,
              MEL-944): era texto livre, que não mudava a cobrança nem os módulos. */}
          <CampoForm
            label="Plano"
            htmlFor="planId"
            dica="O plano da assinatura do escritório, um dos cadastrados em Planos. Sem assinatura, ela é criada ao salvar."
          >
            <Select id="planId" name="planId" defaultValue={defaultValues.planId ?? ""}>
              {/* Assinatura não se apaga por aqui: o "Sem plano" só aparece enquanto não há uma. */}
              {!defaultValues.planId && <option value="">Sem plano</option>}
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
            <Checkbox
              id="active"
              name="active"
              defaultChecked={defaultValues.active}
              label="Workspace ativo"
            />
          </AlinhadoAoCampo>
        </FieldGrid>
      )}

      <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </form>
  );
}
