"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import { AvisoDoResultado, type Resultado } from "@/components/fiscal/motor/EscritasComuns";
import { parametrosIniciais } from "@/lib/fiscal/previa/execucao";
import { solicitarExecucaoNoMotor } from "@/app/(app)/sped-fiscal/motor-actions";
import { useChaveDeIdempotencia } from "@/components/fiscal/motor/useChaveDeIdempotencia";

type Existente = { id?: number; estado?: string; solicitado_por?: string | null };

/**
 * O "Retentar erros" da aba Erros (04/12/2026, MIG-1056): pede ao motor a
 * execução que tenta de novo só as rotas e os documentos com erro, no mês
 * inteiro, com os parâmetros padrão do Executar antigo. Escrita no motor: sem o
 * token de escrita, o botão fica desabilitado com o motivo. O pedido igual que
 * já está na fila abre a confirmação, como no Executar antigo.
 */
export function RetentarErros({ raiz, estabelecimentoId, competencia, pode, motivo }: {
  raiz: string;
  estabelecimentoId: number | null;
  competencia: string;
  pode: boolean;
  motivo: string | null;
}) {
  const router = useRouter();
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const { dialog, requestConfirm } = useConfirm();

  async function enviar(confirmarDuplicado: boolean) {
    const r = await solicitarExecucaoNoMotor({ raiz, estabelecimentoId, parametros: parametrosIniciais(competencia, "erros"), confirmarDuplicado, chave });
    depoisDe(r);
    if (!r.ok && r.codigo === "execucao_duplicada") {
      const existente = (r.detalhe?.existente ?? {}) as Existente;
      setResultado(null);
      requestConfirm({ title: "Já existe um Retentar erros na fila", description: `O pedido #${existente.id ?? "?"} (${existente.estado ?? "aberto"}${existente.solicitado_por ? `, de ${existente.solicitado_por}` : ""}) é do mesmo mês. Pedir outro mesmo assim?`, confirmLabel: "Pedir mesmo assim" }, () => enviar(true));
      return;
    }
    setResultado({ ok: r.ok, mensagem: r.ok ? "Retentar erros na fila do motor. Acompanhe na aba Fila." : r.mensagem });
    if (r.ok) router.refresh();
  }

  return <div className="flex flex-col items-end gap-2">
    <Button variant="secondary" size="sm" disabled={!pode || pendente} loading={pendente} loadingLabel="Enviando…" title={motivo ?? undefined} onClick={() => startTransition(() => enviar(false))}><RotateCcw size={14} aria-hidden /> Retentar erros</Button>
    {motivo && <p className="max-w-80 text-right text-helper text-fg-muted">{motivo}</p>}
    <AvisoDoResultado resultado={resultado} />
    {dialog}
  </div>;
}
