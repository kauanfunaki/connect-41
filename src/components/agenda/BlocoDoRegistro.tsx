"use client";

import { horarioDoRegistro, quemDoRegistro, type RegistroDaAgenda } from "@/lib/agendaRegistros";
import { IconeDoRegistro, estiloDoRegistro, useAbrirRegistro } from "./RegistroDaAgenda";
import type { SetoresDaAgenda } from "./PrazoItem";
import { Button } from "@/components/ui/Button";

type Props = {
  registro: RegistroDaAgenda;
  setores: SetoresDaAgenda;
  /** Posição e altura no eixo de horas, em % (como a reunião). */
  top: string;
  height: string;
  /** Curto demais para a segunda linha. */
  compact?: boolean;
};

/**
 * O registro da Agenda com hora na grade de dia e de semana (04/12/2026,
 * FUN-1039, desenho A): o público na cor do setor, com o setor e quem criou
 * ("BPO · Paulo Lima"); o privado listrado, com cadeado e "Só você vê".
 * Clicar abre a janela do registro — a de editar, para quem criou.
 */
export function BlocoDoRegistro({ registro, setores, top, height, compact = false }: Props) {
  const abrir = useAbrirRegistro();
  const setor = registro.sectorCode ? setores[registro.sectorCode] : undefined;
  const quem = quemDoRegistro(registro, setor?.rotulo);
  const privado = registro.visibilidade === "privado";
  return (
    <div style={{ position: "absolute", top, height, minHeight: 16, left: 2, right: 2 }} className="z-10">
      {/* O `Button` sem caixa: o bloco desenha a forma. O conteúdo vai num
          span só, no topo (`self-start`), como no bloco da reunião. */}
      <Button
        variant="linkMuted"
        onClick={(e) => {
          e.stopPropagation();
          abrir?.(registro);
        }}
        aria-label={`Agenda: ${registro.titulo}, ${horarioDoRegistro(registro)}, ${quem}`}
        data-dica={`${registro.titulo}\n${horarioDoRegistro(registro)} · ${quem}`}
        className="h-full w-full overflow-hidden rounded-md border-l-2 py-1 pl-1.5 pr-1 text-left hover:brightness-95 dark:hover:brightness-125"
        style={estiloDoRegistro(registro, setor?.cor)}
      >
        <span className="flex w-full min-w-0 flex-col self-start">
          <span className={`flex min-w-0 items-center gap-1 text-fs-1 font-medium leading-tight ${privado ? "text-fg-secondary" : "text-fg"}`}>
            <span className="flex-shrink-0 text-fg-muted">
              <IconeDoRegistro registro={registro} />
            </span>
            <span className="truncate">{registro.titulo}</span>
          </span>
          {!compact && <span className="block truncate text-micro leading-tight text-fg-muted">{quem}</span>}
        </span>
      </Button>
    </div>
  );
}
