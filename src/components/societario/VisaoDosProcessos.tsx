import { List, SquareKanban } from "lucide-react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

/**
 * "Lista | Kanban" na barra dos Processos, depois do Filtros (17/12/2026,
 * MEL-1416): eram dois botões no alto, "Ver no kanban" e "Ver como lista". A
 * busca e os filtros que as duas telas têm em comum vão junto.
 */
export function VisaoDosProcessos({ ativa, filtros }: { ativa: "lista" | "kanban"; filtros: Record<string, string | undefined> }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros)) if (v) q.set(k, v);
  const s = q.size > 0 ? `?${q}` : "";
  return (
    <SegmentedControl
      label="Visão dos processos"
      active={ativa}
      items={[
        { key: "lista", label: "Lista", href: `/processos${s}`, icon: <List size={14} aria-hidden /> },
        { key: "kanban", label: "Kanban", href: `/processos/kanban${s}`, icon: <SquareKanban size={14} aria-hidden /> },
      ]}
    />
  );
}
