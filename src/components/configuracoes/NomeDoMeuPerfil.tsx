"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { PerfilState } from "@/app/(app)/configuracoes/actions";

type Props = {
  nome: string;
  email: string;
  salvar: (prev: PerfilState, form: FormData) => Promise<PerfilState>;
};

/**
 * O nome na capa do Meu perfil, com o lápis que abre a janela do nome (P4 ·
 * A1, 02/12/2026). O e-mail aparece travado na janela: só um administrador
 * muda o e-mail de acesso.
 */
export function NomeDoMeuPerfil({ nome, email, salvar }: Props) {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <h2 className="min-w-0 truncate font-display text-[22px] font-bold leading-tight tracking-[-0.01em] text-fg">{nome}</h2>
      <IconButton size="sm" variant="framed" onClick={() => setAberto(true)} aria-label="Editar o nome" title="Editar o nome">
        <Pencil size={14} />
      </IconButton>
      {/* A janela só monta aberta: cada abertura começa com o nome salvo. */}
      {aberto && <JanelaDoNome nome={nome} email={email} salvar={salvar} onFechar={() => setAberto(false)} />}
    </div>
  );
}

function JanelaDoNome({ nome, email, salvar, onFechar }: Props & { onFechar: () => void }) {
  const [state, formAction, isPending] = useActionState(salvar, null);
  const toast = useToast();
  const salvou = state !== null && "success" in state;

  useEffect(() => {
    if (!salvou) return;
    toast.success("Nome atualizado.");
    onFechar();
  }, [salvou, toast, onFechar]);

  return (
    <Modal open onClose={onFechar} title="Seu nome" maxWidth="max-w-md">
      <form action={formAction} className="space-y-4">
        {state && "error" in state && <Aviso>{state.error}</Aviso>}
        <CampoForm label="Nome" htmlFor="perfil-nome" required>
          <Input id="perfil-nome" name="name" type="text" required maxLength={120} defaultValue={nome} autoFocus />
        </CampoForm>
        <CampoForm label="E-mail" htmlFor="perfil-email" travado="Só um administrador pode alterar seu e-mail de acesso.">
          <Input id="perfil-email" type="email" value={email} readOnly disabled />
        </CampoForm>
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
