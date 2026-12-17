"use client";

import { useState, useTransition } from "react";
import { DoorClosed, DoorOpen, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";

type Acao = () => Promise<{ error: string } | null | void>;
type Janela = "encerrar" | "reabrir" | "excluir";

/**
 * O "⋯" da vaga aberta (17/12/2026, MEL-1416): encerrar ou reabrir e, para o
 * administrador, excluir. No alto fica só o "Editar".
 */
export function AcoesDaVaga({ titulo, encerrada, encerrar, reabrir, excluir }: { titulo: string; encerrada: boolean; encerrar: Acao; reabrir: Acao; excluir?: Acao }) {
  const toast = useToast();
  const [janela, setJanela] = useState<Janela | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const abrir = (j: Janela) => {
    setErro(null);
    setJanela(j);
  };
  const DA_JANELA = {
    encerrar: {
      titulo: `Encerrar "${titulo}"?`,
      texto: "A vaga sai das listagens ativas e do portal público. Os candidatos e o histórico do funil são preservados, e você pode reabrir a vaga depois.",
      botao: "Encerrar",
      feito: "Vaga encerrada.",
      acao: encerrar,
    },
    reabrir: {
      titulo: `Reabrir "${titulo}"?`,
      texto: "A vaga volta para o status Aberta e reaparece nas listagens. Se ela estava publicada no portal, volta a ficar visível.",
      botao: "Reabrir",
      feito: "Vaga reaberta.",
      acao: reabrir,
    },
    excluir: { titulo: `Excluir "${titulo}"?`, texto: "Esta ação não pode ser desfeita.", botao: "Excluir", feito: `"${titulo}" excluído.`, acao: excluir ?? encerrar },
  } as const;
  const atual = janela ? DA_JANELA[janela] : null;

  function confirmar() {
    if (!atual) return;
    setErro(null);
    startTransition(async () => {
      const r = await atual.acao();
      if (r && "error" in r) {
        setErro(r.error);
        return;
      }
      toast.success(atual.feito);
      setJanela(null);
    });
  }

  return (
    <>
      <MenuDeMaisAcoes rotulo="Mais ações da vaga" size="md" width={190} sempreMenu>
        {({ close }) => {
          const item = (j: Janela) => () => {
            close();
            abrir(j);
          };
          return (
            <>
              {encerrada ? (
                <ItemDoMenu icone={<DoorOpen />} onClick={item("reabrir")}>
                  Reabrir vaga
                </ItemDoMenu>
              ) : (
                <ItemDoMenu danger icone={<DoorClosed />} onClick={item("encerrar")}>
                  Encerrar vaga
                </ItemDoMenu>
              )}
              {/* Excluir vaga: só o administrador (13/10/2026). Encerrar segue com o gestor. */}
              {excluir && (
                <ItemDoMenu danger icone={<Trash2 />} onClick={item("excluir")}>
                  Excluir vaga
                </ItemDoMenu>
              )}
            </>
          );
        }}
      </MenuDeMaisAcoes>
      <ConfirmDialog
        open={janela !== null}
        title={atual?.titulo ?? ""}
        description={atual?.texto}
        confirmLabel={atual?.botao}
        destructive={janela === "excluir"}
        pending={pendente}
        error={erro}
        onConfirm={confirmar}
        onCancel={() => setJanela(null)}
      />
    </>
  );
}
