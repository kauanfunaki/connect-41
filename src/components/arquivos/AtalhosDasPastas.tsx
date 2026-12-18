"use client";

import { ChevronDown, Folder, FolderInput } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { separarAtalhos, type AtalhoDaPasta } from "@/lib/drive/tela";

/**
 * Os atalhos das pastas do primeiro nível, embaixo do caminho (18/12/2026,
 * MEL-1476, decisão D3): é o primeiro passo na pasta de rede — escolher o setor
 * — e agora se faz sem voltar à raiz da empresa.
 *
 * Com a observação do Kauan ("sem poluir, a 41 tem muitas pastas nos
 * clientes"): à vista só as do modelo e "Enviados pelo cliente", até seis
 * (`separarAtalhos`); as outras ficam no "Mais". A fileira nunca quebra em
 * várias linhas: o que não couber rola de lado.
 */
export function AtalhosDasPastas({ atalhos, ativa, hrefDe, rotulo }: { atalhos: AtalhoDaPasta[]; ativa: string | null; hrefDe: (id: string) => string; rotulo: string }) {
  if (atalhos.length < 2) return null;
  const { aVista, mais } = separarAtalhos(atalhos);
  const maisAtiva = mais.find((a) => a.id === ativa);
  return (
    <nav aria-label={rotulo} className="flex min-w-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
      <span className="shrink-0 pr-1 text-micro font-semibold uppercase tracking-wide text-fg-muted">{rotulo}</span>
      {aVista.map((a) => {
        const Icone = a.enviados ? FolderInput : Folder;
        const aqui = a.id === ativa;
        return (
          <Button
            key={a.id}
            href={hrefDe(a.id)}
            variant={aqui ? "secondary" : "ghost"}
            size="xs"
            className="shrink-0"
            aria-current={aqui ? "location" : undefined}
            data-dica={a.enviados && a.novos > 0 ? `${a.novos} ${a.novos === 1 ? "arquivo que o cliente mandou e ninguém abriu" : "arquivos que o cliente mandou e ninguém abriu"}` : undefined}
          >
            <Icone size={13} aria-hidden className={aqui ? "text-brand" : undefined} />
            {a.nome}
            {a.enviados && a.novos > 0 && (
              <Selo tom="atencao" className="tabular-nums">
                {a.novos}
              </Selo>
            )}
          </Button>
        );
      })}
      {mais.length > 0 && (
        <Popover
          aria-label="Outras pastas da empresa"
          width={260}
          trigger={({ toggle, open }) => (
            <Button type="button" variant={maisAtiva ? "secondary" : "ghost"} size="xs" className="shrink-0" onClick={toggle} aria-expanded={open}>
              {maisAtiva ? maisAtiva.nome : `Mais ${mais.length}`} <ChevronDown size={13} aria-hidden />
            </Button>
          )}
        >
          <div className="flex max-h-80 flex-col overflow-y-auto">
            {mais.map((a) => (
              <ItemDoMenu key={a.id} icone={<Folder size={14} />} href={hrefDe(a.id)}>
                {a.nome}
              </ItemDoMenu>
            ))}
          </div>
        </Popover>
      )}
    </nav>
  );
}
