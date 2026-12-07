"use client";

import { useRef, useState, useTransition } from "react";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import type { PipelineState } from "@/app/(app)/kanban/actions";
import { Button } from "@/components/ui/Button";
import { FormFooter } from "@/components/ui/FormFooter";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type Props = {
  canAct: boolean;
  description: string | null;
  action: (prev: PipelineState, form: FormData) => Promise<PipelineState>;
  /**
   * Dentro da seção recolhível do detalhe (02/12/2026, melhoria-988): sem o
   * cartão e sem o título, que a seção já desenha.
   */
  embutido?: boolean;
};

// Mesma classe usada dentro do editor (src/components/ui/RichTextEditorTiptap.tsx)
// pra renderização e edição terem a mesma tipografia de listas/títulos.
const RICH_TEXT_CLASS =
  "text-body text-fg-secondary [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h2]:text-fs-5 [&_h2]:font-semibold [&_h2]:mt-2 [&_p]:my-1";

// Seção "Descrição / Detalhes" da coluna esquerda — clique para editar, com
// formatação rica (negrito, títulos, listas) via Tiptap. O HTML é sanitizado
// no servidor (src/lib/clientDocuments.ts, mesma allowlist do módulo de
// Documentos para Cliente) antes de ser persistido.
export function DescriptionEditor({ canAct, description, action, embutido = false }: Props) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function openEditing() {
    setError(null);
    setEditing(true);
  }

  function save() {
    if (!formRef.current) return;
    setError(null);
    const form = new FormData(formRef.current);
    startTransition(async () => {
      const res = await action(null, form);
      if (res?.error) setError(res.error);
      else setEditing(false);
    });
  }

  const moldura = embutido ? "" : "bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5";

  if (!canAct) {
    return (
      <div className={moldura}>
        {!embutido && <h2 className="text-card-title font-semibold text-fg mb-3">Descrição</h2>}
        {description ? (
          <div className={RICH_TEXT_CLASS} dangerouslySetInnerHTML={{ __html: description }} /> // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml — HTML sanitizado no servidor (sanitizeDocumentHtml) (MEL-1032)
        ) : (
          <VazioDeSecao>Nenhuma descrição adicionada.</VazioDeSecao>
        )}
      </div>
    );
  }

  return (
    <div className={moldura}>
      <div className={`flex items-center ${embutido ? "justify-end mb-1" : "justify-between mb-3"}`}>
        {!embutido && <h2 className="text-card-title font-semibold text-fg">Descrição</h2>}
        {!editing && (embutido ? !!description : true) && (
          <Button type="button" variant="secondary" size="xs" onClick={openEditing}>
            Editar
          </Button>
        )}
      </div>

      {editing ? (
        <form ref={formRef} className="space-y-2">
          <RichTextEditor name="description" defaultValue={description ?? ""} />
          {/* O rodapé padrão (02/12/2026, melhoria-977): Cancelar e Salvar à
              direita, o principal por último, e o erro ao lado deles. O Salvar
              estava à esquerda do Cancelar. */}
          <FormFooter pending={isPending} size="sm" semDivisoria onSubmit={save} onCancel={() => setEditing(false)} erro={error ?? undefined} />
        </form>
      ) : description ? (
        <div
          onClick={openEditing}
          className={`${RICH_TEXT_CLASS} cursor-text hover:bg-surface-hover rounded-md -mx-1 px-1 py-0.5 transition-colors`}
          dangerouslySetInnerHTML={{ __html: description }} // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml — HTML sanitizado no servidor (sanitizeDocumentHtml) (MEL-1032)
        />
      ) : (
        // Era um link de texto em itálico (até 30/09). É o campo vazio, então
        // tem cara de campo: a área tracejada que se clica para escrever.
        <button
          type="button"
          onClick={openEditing}
          className="w-full text-left rounded-md border border-dashed border-border-strong px-3 py-2.5 text-body text-fg-muted hover:text-fg-secondary hover:bg-surface-hover transition-colors"
        >
          Adicionar uma descrição...
        </button>
      )}
    </div>
  );
}
