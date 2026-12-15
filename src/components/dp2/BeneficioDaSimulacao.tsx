"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

/**
 * Um benefício do "Simular custo" (15/12/2026, MEL-1349): a caixa de marcar e,
 * marcada, o valor do mês embaixo. Desmarcada, o campo some e não vai na URL —
 * o simulador lê a ausência como "sem este benefício".
 */
export function BeneficioDaSimulacao({ id, name, rotulo, apoio, valorInicial }: { id: string; name: string; rotulo: string; apoio?: string; valorInicial?: string }) {
  const [marcado, setMarcado] = useState(valorInicial !== undefined);
  return (
    <div className="flex flex-col gap-2">
      <Checkbox id={`${id}-marcar`} label={rotulo} helper={apoio} checked={marcado} onChange={(e) => setMarcado(e.target.checked)} />
      {marcado && (
        <CampoComMascara id={id} name={name} mascara="dinheiro" placeholder="Valor por mês" defaultValue={valorInicial ?? ""} required aria-label={`${rotulo}: valor por mês`} />
      )}
    </div>
  );
}
