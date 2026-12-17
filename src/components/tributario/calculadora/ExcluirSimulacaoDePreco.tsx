"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { excluirSimulacaoDePreco } from "@/app/(app)/calculadora-tributaria/precos/actions";

/** Exclui uma simulação guardada, com confirmação: não há lixeira. */
export function ExcluirSimulacaoDePreco({ id, nome, revisao }: { id: string; nome: string; revisao: number }) {
  const router = useRouter();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();

  function pedir() {
    requestConfirm(
      {
        title: `Excluir “${nome}”?`,
        description: "A simulação e os itens dela são apagados de vez. Não dá para desfazer.",
        confirmLabel: "Excluir",
        destructive: true,
      },
      async () => {
        const r = await excluirSimulacaoDePreco(id, revisao);
        if ("error" in r) return { error: r.error };
        toast.success("Simulação excluída.");
        router.refresh();
        return null;
      }
    );
  }

  return (
    <>
      {dialog}
      <IconButton aria-label={`Excluir a simulação ${nome}`} onClick={pedir}>
        <Trash2 size={16} />
      </IconButton>
    </>
  );
}
