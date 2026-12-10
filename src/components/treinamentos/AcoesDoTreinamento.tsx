"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

/**
 * O "⋯" do cabeçalho do treinamento (09/12/2026, MEL-1280, D-TRE-4): o
 * "Excluir" ficava à vista ao lado do "Editar"; agora vai no menu, em
 * vermelho, por último. Como no `AcoesDoCiclo`, a exclusão não passa pelo
 * `useConfirm`: a action volta para a lista com `redirect`.
 */
export function AcoesDoTreinamento({ nome, excluir }: { nome: string; excluir: () => Promise<void> }) {
  const [excluindo, setExcluindo] = useState(false);
  const [pendente, startTransition] = useTransition();
  return (
    <>
      <MenuDeMaisAcoes rotulo="Mais ações do treinamento" size="md" align="right" width={220}>
        {({ close }) => (
          <ItemDoMenu
            icone={<Trash2 />}
            danger
            onClick={() => {
              close();
              setExcluindo(true);
            }}
          >
            Excluir treinamento
          </ItemDoMenu>
        )}
      </MenuDeMaisAcoes>
      <ConfirmDialog
        open={excluindo}
        title={`Excluir "${nome}"?`}
        description="As turmas e os participantes saem junto. Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        destructive
        pending={pendente}
        onConfirm={() => startTransition(() => excluir())}
        onCancel={() => setExcluindo(false)}
      />
    </>
  );
}
