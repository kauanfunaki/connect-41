"use client";

import { Check, ChevronDown } from "lucide-react";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { Button } from "@/components/ui/Button";

/**
 * A pílula de ano da lista de competências (09/12/2026, MEL-1280, escolha
 * CL2): "Ano: 2026 ▾", com os anos que a empresa tem e "Todos os anos". O
 * ano vai na URL (`?ano=`), como as outras pílulas de data da barra. Era o
 * corte em 36 competências, sem como achar um mês antigo.
 */
export function PilulaDoAno({ rotulo, opcoes }: { rotulo: string; opcoes: { rotulo: string; href: string; ativo: boolean }[] }) {
  return (
    <Popover
      width={180}
      aria-label="Ano"
      trigger={({ open, toggle }) => (
        <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open} className="rounded-full">
          <span className="text-fg-muted">Ano:</span> {rotulo}
          <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
      )}
    >
      {opcoes.map((o) => (
        <ItemDoMenu key={o.href} href={o.href} icone={o.ativo ? <Check /> : <span aria-hidden className="inline-block size-4" />}>
          {o.rotulo}
        </ItemDoMenu>
      ))}
    </Popover>
  );
}
