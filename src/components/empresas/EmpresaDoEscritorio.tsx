"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/ui/Card";
import { Switch } from "@/components/ui/Switch";

/**
 * A marca "empresa do escritório" na ficha da empresa (06/12/2026, MEL-1141),
 * só para o administrador. Ligada, a equipe do escritório aparece como o
 * quadro desta empresa nos Colaboradores do DP.
 */
export function EmpresaDoEscritorio({
  marcada,
  marcar,
}: {
  marcada: boolean;
  marcar: (marcar: boolean) => Promise<{ error: string } | null>;
}) {
  const [ligada, setLigada] = useState(marcada);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, iniciar] = useTransition();

  const trocar = (novo: boolean) => {
    setErro(null);
    setLigada(novo);
    iniciar(async () => {
      const r = await marcar(novo);
      if (r) {
        setLigada(!novo);
        setErro(r.error);
      }
    });
  };

  return (
    <Card className="p-4">
      <Switch
        id="empresa-do-escritorio"
        checked={ligada}
        onCheckedChange={trocar}
        disabled={gravando}
        rotulo="Empresa do escritório"
        aria-describedby="empresa-do-escritorio-ajuda"
      />
      <p id="empresa-do-escritorio-ajuda" className="mt-1 text-helper text-fg-muted">
        A equipe do escritório é o quadro desta empresa nos Colaboradores do DP. Só o administrador muda.
      </p>
      {erro && (
        <p role="alert" className="mt-2 text-helper text-danger-fg">
          {erro}
        </p>
      )}
    </Card>
  );
}
