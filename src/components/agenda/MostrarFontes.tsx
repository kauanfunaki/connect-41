"use client";

import { ChevronDown, ListFilter, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dropdown } from "@/components/ui/Dropdown";
import { ORIGEM_DAS_FONTES } from "@/components/agenda/BotoesDeFonte";
import { defDaFonte, type FonteDaAgenda } from "@/lib/fontesDaAgenda";
import type { OrigemDasFontes } from "@/lib/agendaDoSetor";

/**
 * "Mostrar ▾" da Agenda (17/12/2026, MEL-1416): as fontes de prazo numa lista,
 * com a bolinha na cor de cada uma, que é a cor dela no calendário. Eram até
 * oito etiquetas numa fileira acima dele (`BotoesDeFonte`, que segue na
 * configuração do setor). O botão diz quantas estão ligadas.
 */
export function MostrarFontes({
  acessiveis,
  ocultas,
  origem,
  onAlternar,
  onRestaurar,
}: {
  acessiveis: readonly FonteDaAgenda[];
  ocultas: readonly FonteDaAgenda[];
  origem?: OrigemDasFontes;
  onAlternar: (fonte: FonteDaAgenda, ligada: boolean) => void;
  onRestaurar: () => void;
}) {
  const fora = new Set(ocultas);
  const ligadas = acessiveis.filter((f) => !fora.has(f)).length;
  const quantas = ligadas === acessiveis.length ? "tudo" : `${ligadas} de ${acessiveis.length}`;
  const aviso = origem ? ORIGEM_DAS_FONTES[origem] : null;
  return (
    <Dropdown
      align="right"
      width={280}
      alturaMaxima="max-h-120"
      trigger={({ open, toggle }) => (
        <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open}>
          <ListFilter size={14} aria-hidden /> Mostrar: {quantas} <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
      )}
    >
      <div className="flex flex-col gap-2 p-1">
        <p className="c41-rotulo px-1">Mostrar na agenda</p>
        <div role="group" aria-label="Fontes dos prazos" className="flex flex-col gap-2.5 px-1 py-1">
          {acessiveis.map((chave) => {
            const def = defDaFonte(chave);
            const ligada = !fora.has(chave);
            return (
              <div key={chave}>
                <Checkbox
                  checked={ligada}
                  onChange={(e) => onAlternar(chave, e.target.checked)}
                  label={
                    <span className="inline-flex items-center gap-2" data-dica={def.descricao}>
                      <span aria-hidden className={`size-2.5 flex-shrink-0 rounded-full ${ligada ? "" : "opacity-40"}`} style={{ background: def.cor }} />
                      {def.rotulo}
                    </span>
                  }
                />
              </div>
            );
          })}
        </div>
        {aviso && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft px-1 pt-2">
            <span className="text-fs-2 text-fg-muted">{aviso}</span>
            {origem === "pessoa" && (
              <Button variant="ghost" size="xs" onClick={onRestaurar}>
                <RotateCcw size={12} /> Restaurar padrão
              </Button>
            )}
          </div>
        )}
      </div>
    </Dropdown>
  );
}
