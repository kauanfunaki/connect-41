"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { CampoForm } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { LIMITES_DO_ENCERRAMENTO } from "@/lib/chamados/encerramento";
import { MOTIVOS_DA_REABERTURA, type MotivoDaReabertura } from "@/lib/chamados/concluido";

type Props = {
  /** O chamado já foi fechado pela régua (`finalizedAt`): reabre do mesmo jeito. */
  fechado: boolean;
  salvando: boolean;
  erro: string;
  onReabrir: (v: { motivo: MotivoDaReabertura; texto: string }) => void;
  onFechar: () => void;
};

const OPCOES = (Object.keys(MOTIVOS_DA_REABERTURA) as MotivoDaReabertura[]).map(valor => ({ valor, rotulo: MOTIVOS_DA_REABERTURA[valor] }));

/**
 * "Reabrir" pela equipe (03/12/2026, FUN-1008): o chamado resolvido, ainda na
 * janela ou já fechado, volta para Em andamento. O motivo é obrigatório e vem
 * de uma lista curta; "Outro" pede o texto. Nenhum motivo vem escolhido: a
 * pessoa escolhe de propósito.
 */
export function ReabrirOChamado({ fechado, salvando, erro, onReabrir, onFechar }: Props) {
  const [motivo, setMotivo] = useState<MotivoDaReabertura | "">("");
  const [texto, setTexto] = useState("");
  const id = useId();
  const outro = motivo === "outro";
  const pronto = !!motivo && (!outro || texto.trim().length >= LIMITES_DO_ENCERRAMENTO.motivoMinimo);
  return (
    <Modal open onClose={() => { if (!salvando) onFechar(); }} title="Reabrir o chamado" maxWidth="max-w-lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pronto && motivo) onReabrir({ motivo, texto: outro ? texto.trim() : "" });
        }}
        className="space-y-4"
      >
        <p className="text-ui text-fg-secondary">
          {fechado ? "O chamado já foi fechado. " : ""}Ele volta para Em andamento, com prazo novo, e quem pediu é avisado.
        </p>
        <fieldset disabled={salvando} className="space-y-4">
          <RadioGroup<MotivoDaReabertura> legenda="Motivo da reabertura" variante="linha" valor={motivo || null} onChange={setMotivo} opcoes={OPCOES} />
          {outro && (
            <CampoForm label="Conte o motivo" htmlFor={`${id}-texto`}>
              <Textarea
                id={`${id}-texto`}
                required
                minLength={LIMITES_DO_ENCERRAMENTO.motivoMinimo}
                maxLength={LIMITES_DO_ENCERRAMENTO.motivoMaximo}
                rows={3}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            </CampoForm>
          )}
        </fieldset>
        <FormFooter
          pending={salvando}
          submitLabel="Reabrir"
          pendingLabel="Reabrindo…"
          submitDisabled={!pronto}
          cancelLabel="Voltar"
          onCancel={onFechar}
          erro={erro || undefined}
        />
      </form>
    </Modal>
  );
}
