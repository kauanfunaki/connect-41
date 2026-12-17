import { Inbox } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";

/**
 * A linha "Esperando você", logo abaixo do cabeçalho (17/12/2026, decisão "Uma
 * ação e um aviso", MEL-1416): o que chegou e espera a conferência de alguém,
 * com a contagem no botão que abre a fila. Só aparece quando há algo — o que
 * espera a pessoa não fica escondido no "⋯", nem ocupa um botão do alto todo
 * dia. Ver docs/DESIGN-SYSTEM-CABECALHO.md.
 */
export function EsperandoVoce({ itens, className = "mb-4" }: { itens: { rotulo: string; href: string }[]; className?: string }) {
  if (itens.length === 0) return null;
  return (
    <Aviso tom="atencao" icone={<Inbox />} className={`items-center! ${className}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-medium">Esperando você</span>
        {itens.map((i) => (
          <Button key={i.href} href={i.href} variant="secondary" size="xs">
            {i.rotulo}
          </Button>
        ))}
      </div>
    </Aviso>
  );
}
