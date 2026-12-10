"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import type { ScheduleState } from "@/app/(app)/pessoas/[id]/escala/actions";
import type { ScheduleStatus } from "@/generated/prisma/enums";
import { SITUACAO_DA_ESCALA } from "./rotulosDoDP";

/** A ordem das trocas no menu: o andamento do dia, e Cancelar por último. */
const TROCAS: ScheduleStatus[] = ["PLANEJADA", "CONFIRMADA", "ALTERADA", "REALIZADA", "CANCELADA"];

/**
 * O "⋯" do dia da escala (09/12/2026, MEL-1280, escolhas S1 e X12): a troca
 * da situação ("Marcar como confirmada") e o Excluir em vermelho, por último.
 * Era um seletor de situação com "Atualizar" em cada linha da ficha.
 */
export function MenuDaEscala({
  personId,
  entryId,
  status,
  atualizar,
  excluir,
}: {
  personId: string;
  entryId: string;
  status: ScheduleStatus;
  atualizar: (personId: string, entryId: string, anterior: ScheduleState, form: FormData) => Promise<ScheduleState>;
  /** Só para o administrador (13/10/2026). */
  excluir?: (personId: string, entryId: string) => Promise<void>;
}) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [, iniciar] = useTransition();
  const trocar = (s: ScheduleStatus) =>
    iniciar(async () => {
      const form = new FormData();
      form.set("status", s);
      const r = await atualizar(personId, entryId, null, form);
      if (r?.error) toast.error(r.error);
      else toast.success(`Dia marcado como ${SITUACAO_DA_ESCALA[s].toLowerCase()}.`);
    });

  return (
    <>
      <MenuDeMaisAcoes align="right" width={220} sempreMenu>
        {({ close }) => (
          <>
            {TROCAS.filter((s) => s !== status).map((s) => (
              <ItemDoMenu key={s} onClick={() => { close(); trocar(s); }}>
                {s === "CANCELADA" ? "Cancelar o dia" : `Marcar como ${SITUACAO_DA_ESCALA[s].toLowerCase()}`}
              </ItemDoMenu>
            ))}
            {excluir && (
              <ItemDoMenu
                icone={<Trash2 />}
                danger
                onClick={() => {
                  close();
                  requestConfirm({ title: "Excluir este dia da escala?", destructive: true, confirmLabel: "Excluir" }, () => excluir(personId, entryId));
                }}
              >
                Excluir
              </ItemDoMenu>
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {dialog}
    </>
  );
}
