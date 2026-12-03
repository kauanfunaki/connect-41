"use client";

import { useRouter } from "next/navigation";
import { FilePen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";
import { useConfirm } from "@/components/ui/useConfirm";
import { descartar } from "@/app/(app)/chamados/actions";

export type RascunhoNaLista = { id: string; titulo: string; salvoEm: string };

/**
 * Os rascunhos no cabeçalho (03/12/2026, MEL-1011, alternativa A): o botão
 * "Rascunhos (N)", ao lado de "Novo chamado", só quando há rascunho. Abre um
 * painel no modelo do `FilterButton` — o rótulo em caixa alta e, por rascunho,
 * o nome, quando foi salvo, "Continuar" e o lixo, que pede confirmação. Era o
 * cartão "Seu rascunho", com chips montados à mão, acima da busca.
 */
export function RascunhosDoCabecalho({ rascunhos }: { rascunhos: RascunhoNaLista[] }) {
  const router = useRouter(), { dialog, requestConfirm } = useConfirm();
  const excluir = (r: RascunhoNaLista) => requestConfirm({ title: "Excluir rascunho?", description: `"${r.titulo}" e os anexos dele serão apagados.`, confirmLabel: "Excluir", destructive: true }, async () => {
    const res = await descartar(r.id); if (!res.ok) throw new Error(res.error); router.refresh();
  });
  if (!rascunhos.length) return null;
  return <>
    <Popover align="right" width={320} aria-label="Rascunhos de chamado" trigger={({ open, toggle }) => (
      <Button variant="secondary" onClick={toggle} aria-expanded={open} aria-haspopup="dialog">
        <FilePen size={14} aria-hidden />Rascunhos ({rascunhos.length})
      </Button>
    )}>
      {({ close }) => <div className="space-y-1.5 p-1">
        <p className="c41-rotulo px-1">Rascunhos</p>
        <ul className="divide-y divide-border">
          {rascunhos.map(r => <li key={r.id} className="flex items-center gap-2 px-1 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-ui font-medium text-fg" data-dica={r.titulo}>{r.titulo}</p>
              <p className="text-helper text-fg-muted tabular-nums">salvo em {r.salvoEm}</p>
            </div>
            <Button size="sm" variant="secondary" href={`/chamados/novo?rascunho=${r.id}`} onClick={close}>Continuar</Button>
            <IconButton size="sm" title={`Excluir o rascunho ${r.titulo}`} onClick={() => { close(); excluir(r); }}><Trash2 size={14} /></IconButton>
          </li>)}
        </ul>
      </div>}
    </Popover>
    {dialog}
  </>;
}
