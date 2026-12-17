"use client";

import { Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { enviarRelatorio } from "@/app/(app)/controladoria/actions";

/** Manda o PDF à diretoria (17/12/2026, FUN-1432). A confirmação diz quem recebe. */
export function EnviarRelatorio({ mes, nomeDoMes, diretoria, comEmail, jaEnviado }: { mes: string; nomeDoMes: string; diretoria: string[]; comEmail: boolean; jaEnviado: boolean }) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const impedimento = !comEmail
    ? "O e-mail de envio do escritório não está configurado. O administrador configura em Integrações."
    : diretoria.length === 0
      ? "Ninguém foi escolhido para receber. O administrador escolhe em Gestão › Para a diretoria."
      : null;
  return (
    <>
      <Button
        size="sm"
        disabled={impedimento !== null}
        title={impedimento ?? undefined}
        onClick={() =>
          requestConfirm(
            {
              title: `${jaEnviado ? "Enviar de novo" : "Enviar"} o relatório de ${nomeDoMes}?`,
              description: `Vai por e-mail, com o PDF anexo, para ${diretoria.join(", ")}. Os números são lidos agora e ficam guardados como saíram. Salve o comentário antes.`,
              confirmLabel: "Enviar à diretoria",
            },
            async () => {
              const r = await enviarRelatorio(mes);
              if (!r.ok) return { error: r.erro };
              toast.success(r.mensagem ?? "Relatório enviado.");
            },
          )
        }
      >
        <Send size={14} /> {jaEnviado ? "Enviar de novo" : "Enviar à diretoria"}
      </Button>
      {dialog}
    </>
  );
}
