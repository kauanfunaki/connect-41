"use client";

import { useState, useTransition } from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { useToast } from "@/components/ui/Toast";
import { AssigneeToggleList } from "@/components/kanban/AssigneeToggleList";

type Props = {
  escolhidos: { id: string; name: string }[];
  pessoas: { id: string; name: string }[];
  salvar: (ids: string[]) => Promise<{ ok: true } | { error: string }>;
};

/**
 * Quem recebe o resumo "Para a diretoria" (02/12/2026, funcionalidade-989): o
 * painel no modelo do Filtros, com as pessoas do escritório; grava ao fechar
 * com "Salvar".
 */
export function DiretoriaDoResumo({ escolhidos, pessoas, salvar }: Props) {
  const [ids, setIds] = useState(escolhidos.map((p) => p.id));
  const [gravando, startTransition] = useTransition();
  const toast = useToast();

  return (
    <Dropdown
      align="right"
      width={300}
      trigger={({ open, toggle }) => (
        <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open}>
          <Users size={14} aria-hidden /> Quem recebe
        </Button>
      )}
    >
      {({ close }) => (
        <div className="space-y-3">
          <FilterButtonSection label="Recebem o resumo do dia">
            <AssigneeToggleList
              allUsers={pessoas}
              selectedIds={ids}
              toggleAction={async (id, marcado) => setIds((a) => (marcado ? [...a, id] : a.filter((x) => x !== id)))}
            />
          </FilterButtonSection>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="xs" onClick={close}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="xs"
              disabled={gravando}
              onClick={() =>
                startTransition(async () => {
                  const r = await salvar(ids);
                  if ("error" in r) toast.error(r.error);
                  else {
                    toast.success("Quem recebe o resumo foi salvo.");
                    close();
                  }
                })
              }
            >
              Salvar
            </Button>
          </div>
        </div>
      )}
    </Dropdown>
  );
}
