"use client";

import { useState, useTransition } from "react";
import { Check, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { mandarParabensNoFeedAction } from "@/app/(app)/academia/actions";

const parabensEmTexto = (n: number) => `${n} parabéns`;

/**
 * O "Parabéns" de um cartão do Feed (Ajustes Gerais 7C, FUN-972; no pé do
 * cartão desde 04/12/2026, MEL-1073). Um por pessoa e item:
 * - quem pode mandar vê "Dar parabéns" (o botão principal do cartão);
 * - depois de mandar, "Parabéns enviado", apagado, que não volta;
 * - no próprio item, a contagem do que recebeu ("4 parabéns");
 * - quem não pode mandar (fora do ranking, sem teste) não vê botão.
 * Quem já deu aparece ao lado, nas fotos (`QuemDeuParabens`).
 */
export function BotaoDeParabensDoFeed({
  acontecimentoId,
  nome,
  total: inicial,
  dei,
  podeMandar,
  eu = false,
}: {
  acontecimentoId: string;
  nome: string;
  total: number;
  dei: boolean;
  podeMandar: boolean;
  /** O item é de quem olha: mostra o que recebeu, sem botão. */
  eu?: boolean;
}) {
  const [enviado, setEnviado] = useState(dei);
  const [total, setTotal] = useState(inicial);
  const [mandando, iniciar] = useTransition();
  const toast = useToast();

  if (eu) {
    if (total === 0) return <span className="text-helper text-fg-muted">Ainda sem parabéns</span>;
    return (
      <span className="inline-flex items-center gap-1.5 text-ui font-semibold text-brand">
        <PartyPopper size={14} aria-hidden />
        {total === 1 ? "1 parabéns recebido" : `${total} parabéns recebidos`}
      </span>
    );
  }
  if (enviado) {
    return (
      <Button size="sm" variant="secondary" disabled aria-label={`Você deu parabéns para ${nome} (${parabensEmTexto(total)})`}>
        <Check size={14} aria-hidden /> Parabéns enviado
      </Button>
    );
  }
  if (!podeMandar) return null;

  function mandar() {
    iniciar(async () => {
      const r = await mandarParabensNoFeedAction(acontecimentoId);
      if ("erro" in r) {
        toast.error(r.erro);
        return;
      }
      setEnviado(true);
      setTotal((n) => n + 1);
      toast.success(`Parabéns enviado para ${nome}.`);
    });
  }

  return (
    <Button size="sm" onClick={mandar} loading={mandando} aria-label={`Dar parabéns para ${nome}${total > 0 ? ` (${parabensEmTexto(total)})` : ""}`}>
      <PartyPopper size={14} aria-hidden /> Dar parabéns
    </Button>
  );
}
