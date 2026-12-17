"use client";

import { useId, useState, useTransition } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { Modal } from "@/components/ui/Modal";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { salvarSaida } from "@/app/(app)/controladoria/actions";
import { MOTIVOS_DA_SAIDA, ROTULO_DO_MOTIVO } from "@/lib/controladoria/clientes";
import type { LinhaDaMovimentacao } from "@/lib/controladoria/clientesServidor";
import { hojeIso } from "@/lib/datas/calendario";

/** Quando e por que o cliente saiu (17/12/2026, FUN-1429). */
export function JanelaDaSaida({ linha, aoFechar }: { linha: LinhaDaMovimentacao; aoFechar: () => void }) {
  const id = useId();
  const toast = useToast();
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setErro(null);
    iniciar(async () => {
      const r = await salvarSaida(form);
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem ?? "Saída registrada.");
      aoFechar();
    });
  }

  return (
    <Modal open onClose={aoFechar} title="Saída do cliente">
      <form onSubmit={salvar} className="space-y-4">
        <p className="text-body font-medium text-fg">{linha.nome}</p>
        <input type="hidden" name="companyId" value={linha.companyId} />
        <input type="hidden" name="movimentoId" value={linha.movimentoId ?? ""} />
        <CampoForm label="Saiu em" htmlFor={`${id}-data`} required>
          <CampoData id={`${id}-data`} name="saidaEm" defaultValue={linha.data ?? ""} max={hojeIso()} required />
        </CampoForm>
        <CampoForm label="Motivo" htmlFor={`${id}-motivo`} required>
          <Select id={`${id}-motivo`} name="saidaMotivo" defaultValue={linha.motivo ?? ""} required>
            <option value="" disabled>
              Escolha
            </option>
            {MOTIVOS_DA_SAIDA.map((m) => (
              <option key={m} value={m}>
                {ROTULO_DO_MOTIVO[m]}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Observação" htmlFor={`${id}-obs`}>
          <Textarea id={`${id}-obs`} name="saidaObservacao" rows={3} maxLength={500} defaultValue={linha.observacao ?? ""} placeholder="O que o cliente disse, o que o escritório tentou" />
        </CampoForm>
        {erro && <Aviso>{erro}</Aviso>}
        <RodapeDaJanela>
          <Button type="button" variant="secondary" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button type="submit" loading={salvando}>
            Salvar saída
          </Button>
        </RodapeDaJanela>
      </form>
    </Modal>
  );
}
