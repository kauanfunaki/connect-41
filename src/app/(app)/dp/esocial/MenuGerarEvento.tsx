"use client";

import { ChevronDown, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";

export type ItemDoGerar = {
  chave: string;
  titulo: string;
  descricao: string;
  href: string;
  /** O motivo de o evento não se gerar agora ("Ninguém desligado com contrato"): o item aparece apagado, com ele. */
  desabilitado?: string;
};

/**
 * "Gerar evento ▾" (09/12/2026, MEL-1280, escolha E2): o catálogo dos não
 * periódicos num menu com a descrição de cada um. Cada item abre a janela do
 * evento pela URL (`?gerar=`). O que depende de cadastro aparece sempre,
 * apagado, com o motivo (X5). Desabilitado inteiro, diz o motivo (quem só
 * consulta a folha).
 */
export function MenuGerarEvento({ itens, bloqueado }: { itens: ItemDoGerar[]; bloqueado?: string | null }) {
  if (bloqueado) {
    return (
      <Button variant="secondary" disabled title={bloqueado}>
        <FilePlus2 size={14} /> Gerar evento <ChevronDown size={13} />
      </Button>
    );
  }
  return (
    <Popover
      align="right"
      width={340}
      aria-label="Gerar evento"
      trigger={({ open, toggle }) => (
        <Button variant="secondary" onClick={toggle} aria-expanded={open} aria-haspopup="menu">
          <FilePlus2 size={14} /> Gerar evento <ChevronDown size={13} />
        </Button>
      )}
    >
      {({ close }) =>
        itens.map((i) =>
          i.desabilitado ? (
            <ItemDoMenu key={i.chave} descricao={i.desabilitado} disabled>
              {i.titulo}
            </ItemDoMenu>
          ) : (
            <ItemDoMenu key={i.chave} href={i.href} descricao={i.descricao} onClick={close}>
              {i.titulo}
            </ItemDoMenu>
          ),
        )
      }
    </Popover>
  );
}
