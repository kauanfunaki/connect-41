"use client";

import { useActionState, useState } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import type { AtualizacaoDaHoraExtra } from "@/app/(app)/pessoas/[id]/horas-extras/actions";
import type { DayType, OvertimeStatus } from "@/generated/prisma/enums";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { MenuDoRegistro } from "./MenuDoRegistro";
import { TIPO_DO_DIA, SITUACAO_DA_HORA_EXTRA, COR_DA_HORA_EXTRA, SeloDoDP, horasDoDP } from "./rotulosDoDP";
import { situacoesDaFicha } from "@/lib/dp/horasExtras";

export type HoraExtraItem = {
  id: string;
  dateLabel: string;
  dayType: DayType;
  overtimeHours: string | null;
  status: OvertimeStatus;
  justification: string | null;
};

type Props = {
  entry: HoraExtraItem;
  updateAction: (prev: AtualizacaoDaHoraExtra, form: FormData) => Promise<AtualizacaoDaHoraExtra>;
  /** Só para o administrador (13/10/2026): sem ela, o "⋯" de remover não aparece. */
  removeAction?: () => Promise<{ error: string } | null | void>;
  canManage: boolean;
};

export function HoraExtraRow({ entry, updateAction, removeAction, canManage }: Props) {
  // "Atualizar" diz que gravou (auditoria de UX, 30/10/2026): antes, sem erro, nada mudava na tela além do selo.
  const toast = useToast();
  const [state, formAction, isPending] = useActionState(async (anterior: Parameters<typeof updateAction>[0], form: FormData) => {
    const r = await updateAction(anterior, form);
    if (!r || !("error" in r)) toast.success("Registro atualizado.");
    return r;
  }, null as AtualizacaoDaHoraExtra);
  const [status, setStatus] = useState(entry.status);

  return (
    <div className="py-3 border-b border-border last:border-0">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ui text-fg">
            {entry.dateLabel} — {TIPO_DO_DIA[entry.dayType]}
            {entry.overtimeHours && ` · ${horasDoDP(entry.overtimeHours)} extras`}
          </p>
          {entry.justification && <p className="text-fs-2 text-fg-muted mt-0.5">{entry.justification}</p>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <SeloDoDP cor={COR_DA_HORA_EXTRA[entry.status]}>{SITUACAO_DA_HORA_EXTRA[entry.status]}</SeloDoDP>
          {/* Remover saiu de ao lado do "Atualizar" para o "⋯" (30/09). */}
          {canManage && removeAction && <MenuDoRegistro titulo="Remover este lançamento?" onRemover={removeAction} />}
        </div>
      </div>

      {/* Revisão de alinhamento (30/09): a situação tem a mesma largura em
          todas as telas da ficha (era w-40, w-44, w-52 ou w-56 conforme a
          tela), a data a de uma data, e tudo na altura do botão. */}
      {canManage && (
        <form action={formAction} className="flex flex-wrap items-center gap-2 mt-3">
          <div className="w-full sm:w-56">
            <Select
              aria-label="Situação"
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as OvertimeStatus)}
            >
              {/* "Enviado para folha" não se escolhe à mão: é a marca do
                  lançamento na competência, e só aparece na hora extra que já
                  está na folha (08/12/2026, BUG-1273). */}
              {situacoesDaFicha(entry.status).map((s) => (
                <option key={s} value={s} disabled={s === "ENVIADO_FOLHA"}>{SITUACAO_DA_HORA_EXTRA[s]}</option>
              ))}
            </Select>
          </div>
          <Button
            variant="secondary"
            size="md"
            type="submit"
            disabled={isPending}
          >
            {isPending ? "Salvando…" : "Atualizar"}
          </Button>
        </form>
      )}

      {state && "error" in state && <Aviso className="mt-2">{state.error}</Aviso>}
      {/* Aprovada, mas fora da folha (08/12/2026, MIG-1173): o percentual vem da convenção da empresa. */}
      {state && "aviso" in state && (
        <Aviso tom="atencao" className="mt-2">
          Aprovada, fora da folha. {state.aviso}
        </Aviso>
      )}
    </div>
  );
}
