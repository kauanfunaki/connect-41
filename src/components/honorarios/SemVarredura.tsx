import { FolderSearch } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * Antes da primeira varredura concluída não há o que mostrar em nenhuma das telas.
 * No cartão, onde a lista estaria (05/12/2026, MEL-1083, docs/DESIGN-SYSTEM-VAZIO.md):
 * solto embaixo das abas, ficava sem moldura nas quatro telas dos Honorários.
 */
export function SemVarredura({ texto }: { texto: string }) {
  return <Card><EmptyState title="Nenhuma varredura concluída ainda" description={texto} icon={<FolderSearch />} /></Card>;
}
