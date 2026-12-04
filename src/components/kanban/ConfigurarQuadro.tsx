"use client";

import { useState, type ComponentProps } from "react";
import { ChevronDown, Copy, Pencil, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";
import { EditPipelineStagesModal } from "@/components/kanban/EditPipelineStagesModal";
import { DuplicarQuadroModal } from "@/components/kanban/DuplicatePipelineButton";

type Props = {
  estagios: Omit<ComponentProps<typeof EditPipelineStagesModal>, "aberto" | "aoFechar">;
  /** Sem empresa ou pessoa no escritório, não há para quem duplicar: o item sai. */
  duplicar: Omit<ComponentProps<typeof DuplicarQuadroModal>, "aberto" | "aoFechar"> | null;
};

/**
 * O "Configurar" do quadro (04/12/2026, MEL-1048): "Editar estágios" e
 * "Duplicar" num botão só, pedido do Kauan sobre a alternativa A do quadro
 * compacto — o cabeçalho numa linha não comportava três botões além da busca.
 * O menu é o `Popover` com `ItemDoMenu`, a mesma peça do "⋯" e do Configurar do
 * Meu dia; cada item abre a sua janela, montada fora do menu para não sumir
 * quando ele fecha.
 */
export function ConfigurarQuadro({ estagios, duplicar }: Props) {
  const [janela, setJanela] = useState<"estagios" | "duplicar" | null>(null);
  const fechar = () => setJanela(null);
  return (
    <>
      <Popover
        align="right"
        width={260}
        aria-label="Configurar o quadro"
        trigger={({ open, toggle }) => (
          <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open} aria-haspopup="menu">
            <SlidersHorizontal size={14} aria-hidden /> Configurar <ChevronDown size={12} aria-hidden />
          </Button>
        )}
      >
        {({ close }) => (
          <div className="flex flex-col gap-0.5">
            <ItemDoMenu
              icone={<Pencil />}
              descricao="Nome, cor, ordem e qual conclui"
              onClick={() => {
                close();
                setJanela("estagios");
              }}
            >
              Editar estágios
            </ItemDoMenu>
            {duplicar && (
              <ItemDoMenu
                icone={<Copy />}
                descricao="Uma cópia para outra empresa ou pessoa"
                onClick={() => {
                  close();
                  setJanela("duplicar");
                }}
              >
                Duplicar
              </ItemDoMenu>
            )}
          </div>
        )}
      </Popover>
      {janela === "estagios" && <EditPipelineStagesModal {...estagios} aberto aoFechar={fechar} />}
      {janela === "duplicar" && duplicar && <DuplicarQuadroModal {...duplicar} aberto aoFechar={fechar} />}
    </>
  );
}
