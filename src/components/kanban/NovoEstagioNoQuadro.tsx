"use client";

import { useId, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { StageDotType } from "@/components/kanban/StageDot";
import type { EditStagesState, StageInput } from "@/app/(app)/kanban/actions";
import { corDoEstagioNovo } from "@/components/kanban/EditPipelineStagesModal";

type Props = {
  /** Os estágios de hoje, na ordem — o novo entra depois do último. */
  estagios: { id: string; name: string; color: string; type: StageDotType }[];
  /** O mesmo `atualizarEstagios` do "Editar estágios", com a lista inteira. */
  salvar: (stages: StageInput[]) => Promise<EditStagesState>;
};

/**
 * "Adicionar estágio" como uma coluna clara depois da última, como no Trello
 * (04/12/2026, MEL-1048, alternativa A do quadro compacto). Fechada, é a coluna
 * tracejada; aberta, o nome se escreve ali: Enter grava, Esc cancela. Cor,
 * ordem e "conclui atividades" continuam no Configurar › Editar estágios.
 */
export function NovoEstagioNoQuadro({ estagios, salvar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [pendente, startTransition] = useTransition();
  const toast = useToast();
  const id = useId();

  function cancelar() {
    setNome("");
    setAberto(false);
  }

  function gravar() {
    const limpo = nome.trim();
    if (!limpo || pendente) return;
    startTransition(async () => {
      try {
        const r = await salvar([
          ...estagios.map((s) => ({ id: s.id, name: s.name, color: s.color, type: s.type })),
          { name: limpo, color: corDoEstagioNovo(estagios.length), type: "NOT_STARTED" },
        ]);
        if (r?.error) {
          toast.error(r.error);
          return;
        }
        cancelar();
      } catch {
        toast.error("Não deu para falar com o servidor. O estágio não foi criado.");
      }
    });
  }

  if (!aberto) {
    return (
      <div className="w-[220px] flex-shrink-0 self-start">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setAberto(true)}
          className="w-full justify-start h-11 rounded-lg border-[1.5px] border-dashed border-brand/35 bg-brand-subtle text-brand hover:bg-brand-subtle hover:border-brand"
        >
          <Plus size={14} aria-hidden /> Adicionar estágio
        </Button>
      </div>
    );
  }

  return (
    <div className="w-[220px] flex-shrink-0 self-start rounded-lg border border-border bg-canvas p-2.5 space-y-2">
      <Input
        id={id}
        compact
        autoFocus
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            gravar();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancelar();
          }
        }}
        maxLength={100}
        placeholder="Nome do estágio"
        aria-label="Nome do estágio novo"
        readOnly={pendente}
      />
      <div className="flex items-center gap-2">
        <Button type="button" variant="primary" size="xs" onClick={gravar} disabled={!nome.trim() || pendente}>
          {pendente ? "Gravando…" : "Gravar"}
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={cancelar} disabled={pendente}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
