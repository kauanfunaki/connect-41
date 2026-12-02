"use client";

import { useActionState, useEffect, useState } from "react";
import { Lock, Pencil } from "lucide-react";
import type { TenantState } from "@/app/(app)/admin/tenant/actions";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

type Props = {
  nome: string;
  cnpj: string | null;
  /** O código interno só interessa a quem administra a plataforma (Ajustes de 27/10/2026). */
  slug: string | null;
  salvar: (prev: TenantState, form: FormData) => Promise<TenantState>;
};

/**
 * O nome na capa da Empresa (tenant), com o lápis que abre "Dados do
 * escritório": nome e CNPJ (Ajustes Gerais 6B, P4 · B1, 02/12/2026). Era a
 * seção de cima da tela, com o plano junto; o plano foi para Assinatura.
 */
export function NomeDaEmpresa({ nome, cnpj, slug, salvar }: Props) {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <h2 className="min-w-0 truncate font-display text-[22px] font-bold leading-tight tracking-[-0.01em] text-fg">{nome}</h2>
      <IconButton size="sm" variant="framed" onClick={() => setAberto(true)} aria-label="Editar nome e CNPJ" title="Editar nome e CNPJ">
        <Pencil size={14} />
      </IconButton>
      {/* A janela só monta aberta: cada abertura começa com o que está salvo. */}
      {aberto && <JanelaDosDados nome={nome} cnpj={cnpj} slug={slug} salvar={salvar} onFechar={() => setAberto(false)} />}
    </div>
  );
}

function JanelaDosDados({ nome, cnpj, slug, salvar, onFechar }: Props & { onFechar: () => void }) {
  const [state, formAction, isPending] = useActionState(salvar, null);
  const toast = useToast();
  const salvou = state !== null && "success" in state;

  useEffect(() => {
    if (!salvou) return;
    toast.success("Dados atualizados.");
    onFechar();
  }, [salvou, toast, onFechar]);

  return (
    <Modal open onClose={onFechar} title="Dados do escritório" maxWidth="max-w-lg">
      <form action={formAction} className="space-y-4">
        {state && "error" in state && <Aviso>{state.error}</Aviso>}
        <CampoForm label="Nome" htmlFor="tenant-nome" required>
          <Input id="tenant-nome" name="name" type="text" required defaultValue={nome} autoFocus />
        </CampoForm>
        <CampoForm label="CNPJ" htmlFor="tenant-cnpj">
          <Input id="tenant-cnpj" name="cnpj" type="text" defaultValue={cnpj ?? ""} placeholder="00.000.000/0000-00" className="max-w-[14rem]" />
        </CampoForm>
        {slug && (
          <p className="flex items-center gap-2 text-helper text-fg-muted">
            <Lock size={13} className="flex-shrink-0" aria-hidden />
            Código interno <span className="font-mono text-fg">{slug}</span> · não muda por aqui
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" loading={isPending}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
