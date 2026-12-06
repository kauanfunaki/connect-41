"use client";

// "Copiar de outro mês" do orçamento (06/12/2026, MEL-1150), como no
// Orçamento de caixa do Omie: escolhe o mês de origem e o previsto dele vai
// para o mês aberto, no lugar do que estava lá. Só em rascunho.

import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { copiarMesDoOrcamento } from "@/app/(app)/dre/orcamento/actions";
import { nomeDoMes } from "@/lib/dre/orcamento/doMes";

export function CopiarMes({ budgetId, ano, mes, lidoEm }: { budgetId: string; ano: number; mes: number; lidoEm: string }) {
  const [de, setDe] = useState(mes === 1 ? 2 : mes - 1);
  const meses = Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => m !== mes);
  const origem = nomeDoMes(ano, de);
  const destino = nomeDoMes(ano, mes);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select compact aria-label="Copiar o previsto de qual mês" value={String(de)} onChange={(e) => setDe(Number(e.target.value))} className="w-48">
        {meses.map((m) => (
          <option key={m} value={m}>
            {nomeDoMes(ano, m)}
          </option>
        ))}
      </Select>
      <ConfirmActionButton
        label="Copiar para este mês"
        title={`Copiar o previsto de ${origem} para ${destino}?`}
        description={`O previsto de ${destino} nesta versão é trocado pelo de ${origem}. O realizado e os títulos não mudam.`}
        confirmLabel="Copiar"
        successMessage={`Previsto de ${origem} copiado para ${destino}.`}
        action={async () => {
          const r = await copiarMesDoOrcamento({ budgetId, de, para: mes, lidoEm });
          return "error" in r ? r : null;
        }}
      />
    </div>
  );
}
