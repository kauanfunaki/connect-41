import { CheckCircle2 } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";

type Props = {
  isCompleted: boolean;
  completedByLabel: string | null; // ex: "Concluída em 22/07 por Ana"
};

// O aviso verde da tarefa concluída, com quem concluiu e quando. Concluir e
// reabrir moraram aqui e na linha da Situação até 02/12/2026, quando foram para
// a barra do topo da tarefa (melhoria-952, `BarraDaTarefa`).
export function CompletionBanner({ isCompleted, completedByLabel }: Props) {
  if (!isCompleted) return null;
  return (
    <Aviso tom="sucesso" className="flex items-center gap-2 mb-4 font-medium">
      <CheckCircle2 size={16} aria-hidden />
      {completedByLabel ?? "Atividade concluída"}
    </Aviso>
  );
}
