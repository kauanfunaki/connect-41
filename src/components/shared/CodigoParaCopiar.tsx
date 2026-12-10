"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";

/**
 * Um código longo para a pessoa copiar e colar em outro lugar — a linha
 * digitável do boleto, o PIX copia e cola (08/12/2026, FUN-1263): o rótulo em
 * cima, o código inteiro em letra de máquina numa caixa de apoio (quebra onde
 * precisar, nunca corta com "…") e o "Copiar" ao lado, que diz "Copiado" por
 * um instante. Regra em docs/DESIGN-SYSTEM-FORMULARIOS.md.
 *
 * Sem `rotulo` (10/12/2026, BUG-1321): o código de um passo do
 * `PassosNumerados`, em que a frase do passo já diz o que ele faz.
 */
export function CodigoParaCopiar({ rotulo, codigo }: { rotulo?: string; codigo: string }) {
  const [estado, setEstado] = useState<"parado" | "copiado" | "falhou">("parado");
  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setEstado("copiado");
      setTimeout(() => setEstado("parado"), 1500);
    } catch {
      setEstado("falhou");
    }
  }
  return (
    <div className="flex flex-col gap-1">
      {rotulo && <span className="text-helper text-fg-secondary">{rotulo}</span>}
      <div className="flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border border-border-soft bg-surface-2 px-2 py-1.5 font-mono text-ui text-fg">{codigo}</code>
        <Button type="button" size="sm" variant="secondary" onClick={copiar} className="shrink-0">
          {estado === "copiado" ? <Check size={14} /> : <Copy size={14} />}
          {estado === "copiado" ? "Copiado" : estado === "falhou" ? "Não copiou" : "Copiar"}
        </Button>
      </div>
    </div>
  );
}
