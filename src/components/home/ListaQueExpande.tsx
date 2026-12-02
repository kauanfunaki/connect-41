"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Contador } from "@/components/ui/Contador";

/**
 * Os primeiros `limite` itens e um "Ver todos" que abre o resto ali mesmo
 * (02/12/2026, MEL-946): o "Seu setor" do Início não tem tela de lista para
 * onde levar.
 */
export function ListaQueExpande({ itens, limite, className = "" }: { itens: React.ReactNode[]; limite: number; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const sobra = itens.length > limite;
  return (
    <>
      <div className={className}>{aberta || !sobra ? itens : itens.slice(0, limite)}</div>
      {sobra && (
        <div className="mt-3 flex justify-end border-t border-border pt-3">
          <Button variant="secondary" size="xs" onClick={() => setAberta((a) => !a)} aria-expanded={aberta}>
            {aberta ? (
              "Mostrar menos"
            ) : (
              <>
                Ver todos <Contador valor={itens.length} pequeno teto={Number.MAX_SAFE_INTEGER} />
              </>
            )}
          </Button>
        </div>
      )}
    </>
  );
}
