"use client";

import type { ComponentProps } from "react";
import { Select } from "@/components/ui/Select";
import { BandeiraDaPrioridade } from "@/components/ui/Prioridade";
import { rotuloDaPrioridade, type NivelDePrioridade } from "@/lib/prioridade";

export type OpcaoDePrioridade = {
  /** O valor gravado pelo módulo ("NORMAL", "MEDIA", "2"…). */
  valor: string;
  /** O nível que a tela mostra; `null` é "Sem prioridade". */
  nivel: NivelDePrioridade | null;
};

/**
 * O seletor de prioridade do formulário (04/12/2026, MEL-1067): o `Select` de
 * sempre, com a bandeira de cada nível antes do nome — na lista e no campo —,
 * a mesma marca da tabela e da ficha. O nome sai de `lib/prioridade.ts`
 * ("Média" também para o NORMAL do Societário). Regra em
 * docs/DESIGN-SYSTEM-PRIORIDADE.md.
 */
export function SelectDePrioridade({
  opcoes,
  ...props
}: Omit<ComponentProps<typeof Select>, "children" | "iconeDaOpcao"> & { opcoes: readonly OpcaoDePrioridade[] }) {
  const nivelDe = new Map(opcoes.map((o) => [o.valor, o.nivel]));
  return (
    <Select
      {...props}
      iconeDaOpcao={(valor) => {
        const nivel = nivelDe.get(valor);
        return nivel ? <BandeiraDaPrioridade nivel={nivel} /> : null;
      }}
    >
      {opcoes.map((o) => (
        <option key={o.valor} value={o.valor}>
          {rotuloDaPrioridade(o.nivel)}
        </option>
      ))}
    </Select>
  );
}
