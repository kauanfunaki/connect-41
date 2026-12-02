"use client";

import Link from "next/link";
import { Check, ChevronDown, FolderKanban } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { SECTOR_ICONS } from "@/components/shell/iconesDosSetores";

type Opcao = { code: string; label: string; href: string };

/**
 * De qual setor é o Apoio aberto (05/11/2026): só em "Todos os setores" e para
 * quem alcança mais de um — dentro de um setor, a tela é a dele e o seletor
 * não aparece.
 *
 * Desde 02/12/2026 (melhoria-949, escolha P2-C: A) é um botão no fim da
 * fileira de abas do Apoio, e não uma segunda fileira de abas embaixo da
 * primeira: o painel segue o do "Filtros" (`FilterButton`) — rótulo em caixa
 * alta e uma opção por linha, com a marcada no fim. Cada opção é um link
 * (`?setor=`), como eram as abas: a aba aberta continua a mesma.
 */
export function SeletorDoSetorDoApoio({ setor, rotulo, opcoes }: { setor: string; rotulo: string; opcoes: Opcao[] }) {
  const icone = (code: string) => SECTOR_ICONS[code] ?? <FolderKanban />;
  return (
    <Dropdown
      align="right"
      width={240}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="true"
          aria-label={`Setor: ${rotulo}. Trocar de setor`}
          // A medida e os estados do botão "Filtros": 32px, borda forte, e a
          // cor da marca enquanto o painel está aberto.
          className={`inline-flex h-8 max-w-56 flex-shrink-0 items-center gap-1.5 rounded-md border px-3 text-button-sm font-semibold transition-colors ${
            open ? "border-brand/40 bg-brand-subtle text-fg" : "border-border-strong text-fg-secondary hover:bg-surface-hover"
          }`}
        >
          <span aria-hidden className="flex flex-shrink-0 [&>svg]:size-3.5">
            {icone(setor)}
          </span>
          <span className="truncate">{rotulo}</span>
          <ChevronDown size={14} aria-hidden className={`flex-shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {({ close }) => (
        <div className="space-y-1.5">
          <p className="c41-rotulo px-1">Setor</p>
          <ul className="flex flex-col gap-0.5">
            {opcoes.map((o) => {
              const marcado = o.code === setor;
              return (
                <li key={o.code}>
                  <Link
                    href={o.href}
                    onClick={close}
                    aria-current={marcado ? "true" : undefined}
                    className={`flex h-9 items-center gap-2 rounded-md px-2.5 text-ui transition-colors hover:bg-surface-hover ${marcado ? "bg-surface-hover font-medium text-fg" : "text-fg-secondary"}`}
                  >
                    <span aria-hidden className="flex flex-shrink-0 text-fg-muted [&>svg]:size-4">
                      {icone(o.code)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {marcado && <Check size={14} aria-hidden className="flex-shrink-0 text-brand" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dropdown>
  );
}
