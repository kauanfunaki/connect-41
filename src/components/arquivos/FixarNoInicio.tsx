"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Star, StarOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { fixarNosArquivos } from "@/app/(app)/arquivos/atalhosActions";

const FALHA = "Não deu para falar com o Connect. Tente de novo.";

/**
 * Fixar e desafixar no início dos Arquivos (18/12/2026, MEL-1477, H1): o aviso
 * diz onde a fixada aparece, e a tela recarrega para o "⋯" trocar o rótulo.
 */
export function useFixarNoInicio() {
  const router = useRouter();
  const toast = useToast();
  const [pendente, startTransition] = useTransition();
  function fixar(tipo: "pasta" | "empresa", id: string, nome: string, sim: boolean) {
    startTransition(async () => {
      const r = await fixarNosArquivos(tipo, id, sim).catch(() => ({ error: FALHA }));
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success(sim ? `“${nome}” fixada no início dos Arquivos.` : `“${nome}” saiu das fixadas.`);
      router.refresh();
    });
  }
  return { fixar, pendente };
}

/** O "Fixar no início" da empresa, ao lado da "Ficha da empresa". */
export function FixarEmpresa({ id, nome, fixada }: { id: string; nome?: string; fixada: boolean }) {
  const { fixar, pendente } = useFixarNoInicio();
  return (
    <Button type="button" variant="secondary" size="sm" onClick={() => fixar("empresa", id, nome ?? "Empresa", !fixada)} loading={pendente} loadingLabel={fixada ? "Desafixando…" : "Fixando…"} aria-pressed={fixada}>
      {fixada ? <StarOff size={14} aria-hidden /> : <Star size={14} aria-hidden />} {fixada ? "Desafixar do início" : "Fixar no início"}
    </Button>
  );
}
