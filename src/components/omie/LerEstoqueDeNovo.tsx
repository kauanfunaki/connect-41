"use client";

// "Ler de novo" da tela Estoque do Omie (03/12/2026, FUN-1001): lê a posição
// outra vez no Omie. O Omie não repete a mesma consulta em menos de um minuto;
// nesse caso o aviso diz a hora em que pode, ao lado do botão.

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { lerEstoqueDeNovo } from "@/app/(app)/estoque-do-omie/actions";

export function LerEstoqueDeNovo({ companyId }: { companyId: string }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {erro && (
        <span role="status" className="text-helper text-danger max-w-xs">
          {erro}
        </span>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        loading={pendente}
        loadingLabel="Lendo…"
        onClick={() => {
          setErro(null);
          startTransition(async () => {
            const r = await lerEstoqueDeNovo(companyId);
            if ("error" in r) setErro(r.error);
          });
        }}
      >
        <RefreshCw size={14} /> Ler de novo
      </Button>
    </span>
  );
}
