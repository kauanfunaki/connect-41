"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { escolherAmbienteEsocialAction } from "@/app/(app)/dp/acoes/ambienteEsocial";
import { NOME_DO_AMBIENTE, type AmbienteDoEsocial } from "@/lib/dp2/esocial/ambiente";

const OPCOES = [
  { valor: "1" as const, rotulo: "Produção", descricao: "Declaração oficial da empresa. Para os clientes." },
  { valor: "2" as const, rotulo: "Produção restrita", descricao: "Ambiente de testes do governo: não vale como entrega." },
];

/** O aviso do ambiente em que a empresa envia (FUN-1353). */
export function AvisoDoAmbiente({ ambiente }: { ambiente: AmbienteDoEsocial }) {
  return ambiente === "1" ? (
    <Aviso tom="atencao">Envio em produção: os eventos valem como declaração oficial da empresa.</Aviso>
  ) : (
    <Aviso tom="teste">Envio em teste: produção restrita do eSocial (tpAmb 2), que não vale como entrega.</Aviso>
  );
}

/**
 * Escolher o ambiente do eSocial da empresa (15/12/2026, FUN-1353): na
 * Configuração do DP e no primeiro envio. A produção pede confirmação.
 */
export function EscolhaDoAmbiente({ companyId, atual, aoEscolher, legendaOculta = false }: { companyId: string; atual: AmbienteDoEsocial | null; aoEscolher?: () => void; /** O título já está à vista (a seção da Configuração). */ legendaOculta?: boolean }) {
  const router = useRouter();
  const avisos = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [valor, setValor] = useState<AmbienteDoEsocial | null>(atual);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);

  const gravar = async (confirmou: boolean) => {
    if (!valor) return null;
    const r = await escolherAmbienteEsocialAction(companyId, valor, confirmou);
    if (!r.ok) return { error: r.erro };
    avisos.success(r.texto);
    router.refresh();
    aoEscolher?.();
    return null;
  };

  const usar = async () => {
    setErro(null);
    if (valor === "1") {
      requestConfirm(
        {
          title: "Enviar em produção?",
          description: "A partir de agora os eventos desta empresa vão para a produção do eSocial e valem como declaração oficial. Os enviados na produção restrita ficam na fila como \"Teste\".",
          confirmLabel: "Usar produção",
        },
        () => gravar(true)
      );
      return;
    }
    setGravando(true);
    try {
      const r = await gravar(false);
      if (r) setErro(r.error);
    } finally {
      setGravando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <RadioGroup legenda="Ambiente do eSocial" legendaOculta={legendaOculta} opcoes={OPCOES} valor={valor} onChange={setValor} colunas="sm:grid-cols-2" />
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <div>
        <Button onClick={() => void usar()} disabled={!valor || valor === atual || gravando}>
          {valor ? `Usar ${NOME_DO_AMBIENTE[valor]}` : "Escolha o ambiente"}
        </Button>
      </div>
      {dialog}
    </div>
  );
}
