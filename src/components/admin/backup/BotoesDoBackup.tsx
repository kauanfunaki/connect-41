"use client";

import { useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { cancelarPedidoDeBackup, marcarPassoDoBackupFeito } from "@/app/(app)/admin/backup/actions";

/** "Cancelar pedido": só enquanto o serviço não pegou (09/12/2026, FUN-1296). */
export function CancelarPedidoDeBackup({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  return (
    <Button
      type="button"
      size="xs"
      variant="secondary"
      disabled={pendente}
      onClick={() =>
        iniciar(async () => {
          const r = await cancelarPedidoDeBackup(id);
          if (r.ok) toast.success("Pedido cancelado.");
          else toast.error(r.erro);
        })
      }
    >
      {pendente ? "Cancelando…" : "Cancelar pedido"}
    </Button>
  );
}

/** "Feito hoje" de um passo à mão: grava a data e quem marcou (09/12/2026, FUN-1296, escolha 2.7). */
export function PassoFeitoHoje({ passo, titulo }: { passo: string; titulo: string }) {
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  return (
    <Button
      type="button"
      size="xs"
      variant="secondary"
      disabled={pendente}
      className="shrink-0"
      onClick={() =>
        iniciar(async () => {
          const r = await marcarPassoDoBackupFeito(passo);
          if (r.ok) toast.success(`“${titulo}” marcado como feito hoje.`);
          else toast.error(r.erro);
        })
      }
    >
      <Check size={14} />
      {pendente ? "Marcando…" : "Feito hoje"}
      <span className="sr-only">: {titulo}</span>
    </Button>
  );
}
