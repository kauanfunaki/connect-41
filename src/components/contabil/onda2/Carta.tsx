"use client";

import { useActionState, useState, useTransition } from "react";
import { FilePen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import type { ActionState } from "@/lib/actionState";
import { useAoTerminar } from "./useAoTerminar";

type Acao = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** O modelo da carta do escritório: título e texto com os campos entre chaves. */
export function ModeloDaCarta({ titulo, texto, personalizado, action, restaurar }: { titulo: string; texto: string; personalizado: boolean; action: Acao; restaurar: () => Promise<ActionState> }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success("Modelo gravado.");
  });
  return (
    <>
      <Button variant="secondary" onClick={() => setAberto(true)}>
        <FilePen size={14} aria-hidden /> Modelo da carta
      </Button>
      <SlideOver open={aberto} onClose={() => setAberto(false)} title="Modelo da carta de responsabilidade" width="max-w-2xl">
        <form action={formAction} className="flex flex-col gap-4">
          <p className="text-helper text-fg-muted">
            Campos que a carta preenche: {"{empresa}"}, {"{cnpj}"}, {"{exercicio}"}, {"{data}"} e {"{responsavel}"}. Deixe uma linha em branco entre os parágrafos. Vale para as cartas geradas daqui em diante.
          </p>
          <CampoForm label="Título" htmlFor="carta-titulo" required>
            <Input id="carta-titulo" name="titulo" defaultValue={titulo} maxLength={180} required />
          </CampoForm>
          <CampoForm label="Texto" htmlFor="carta-texto" required>
            <Textarea id="carta-texto" name="texto" defaultValue={texto} rows={22} maxLength={20000} required />
          </CampoForm>
          {personalizado && (
            <div>
              <ConfirmActionButton
                action={restaurar}
                label="Voltar ao texto padrão"
                title="Voltar ao texto padrão do Connect?"
                description="O modelo do escritório é apagado. As cartas já geradas não mudam."
                confirmLabel="Voltar ao padrão"
                successMessage="Modelo padrão restaurado."
                variant="ghost"
              />
            </div>
          )}
          <FormFooter pending={isPending} submitLabel="Gravar modelo" pendingLabel="Gravando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

type Resultado = { error: string } | { ok: string } | null;

/** Um botão de lote com confirmação: a mensagem do resultado sai no aviso flutuante. */
export function BotaoDoLote({ rotulo, titulo, descricao, action, variante = "primary" }: { rotulo: string; titulo: string; descricao: string; action: () => Promise<Resultado>; variante?: "primary" | "secondary" }) {
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  return (
    <>
      <Button variant={variante} onClick={() => setAberto(true)} loading={pendente} loadingLabel="Processando…">
        {rotulo}
      </Button>
      <ConfirmDialog
        open={aberto}
        title={titulo}
        description={descricao}
        confirmLabel={rotulo}
        pending={pendente}
        pendingLabel="Processando…"
        onCancel={() => setAberto(false)}
        onConfirm={() =>
          iniciar(async () => {
            const r = await action();
            setAberto(false);
            if (r && "error" in r) toast.error(r.error);
            else if (r) toast.success(r.ok);
          })
        }
      />
    </>
  );
}
