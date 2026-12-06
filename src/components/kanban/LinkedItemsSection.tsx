"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { getRecentLinkedIds, pushRecentLinkedId } from "@/lib/kanbanRecentLinks";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { segmentoDaTarefa } from "@/lib/enderecoCurto";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// `number`: o link vai pelo endereço curto, tarefa-77 (10/11/2026).
export type LinkedItem = { id: string; number?: number; name: string };
export type LinkCandidate = { id: string; name: string };

type Props = {
  canAct: boolean;
  basePath: string;
  links: LinkedItem[];
  candidates: LinkCandidate[]; // outras tarefas do mesmo kanban, pra buscar/vincular
  createAction: (linkedItemId: string) => Promise<void>;
  deleteAction: (linkedItemId: string) => Promise<void>;
};

// "Vincular itens ou adicionar dependências" — só registra a relação entre
// duas tarefas (sem bloquear nada automaticamente).
// Cartão e cabeçalho vêm do DetailSection que envolve esta seção.
export function LinkedItemsSection({ canAct, basePath, links, candidates, createAction, deleteAction }: Props) {
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [, startTransition] = useTransition();

  const available = candidates.filter((c) => !links.some((l) => l.id === c.id));
  const matches = query.trim()
    ? available.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8)
    : getRecentLinkedIds()
        .map((recentId) => available.find((c) => c.id === recentId))
        .filter((c): c is LinkCandidate => c != null)
        .slice(0, 8);
  const showingRecents = !query.trim() && matches.length > 0;

  return (
    <div>
      {links.length === 0 && (
        <VazioDeSecao>Nenhuma atividade vinculada.</VazioDeSecao>
      )}

      {links.length > 0 && (
        <div className="divide-y divide-border mb-3">
          {links.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 py-1.5 group">
              <Link href={`${basePath}/itens/${segmentoDaTarefa(l)}`} className="text-fs-3 text-fg hover:text-brand transition-colors truncate">
                {l.name}
              </Link>
              {canAct && (
                <IconButton
                  type="button"
                  size="sm"
                  onClick={() => startTransition(() => deleteAction(l.id))}
                  aria-label="Desvincular atividade"
                  className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 size={13} />
                </IconButton>
              )}
            </div>
          ))}
        </div>
      )}

      {canAct && (
        picking ? (
          <div className="relative">
            <div className="flex items-center gap-2">
              <Input compact value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar atividade…" autoFocus />
              <IconButton type="button" size="md" onClick={() => { setPicking(false); setQuery(""); }} aria-label="Cancelar busca" className="flex-shrink-0">
                <X size={14} />
              </IconButton>
            </div>
            {matches.length > 0 && (
              <div className="mt-1 bg-surface-elevated border border-border-strong rounded-lg shadow-[var(--c41-shadow-lg)] max-h-48 overflow-y-auto">
                {showingRecents && (
                  <p className="px-3 pt-2 pb-1 text-micro font-semibold uppercase tracking-wide text-fg-muted">Recentes</p>
                )}
                {matches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      pushRecentLinkedId(c.id);
                      startTransition(() => createAction(c.id));
                      setQuery("");
                      setPicking(false);
                    }}
                    className="w-full text-left px-3 py-2 text-fs-3 text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors truncate"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          // Era texto solto (30/09): ação é botão.
          <Button variant="secondary" size="xs" type="button" onClick={() => setPicking(true)}>
            <Plus size={11} /> Vincular tarefa
          </Button>
        )
      )}
    </div>
  );
}
