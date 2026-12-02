"use client";

import { useState, useTransition } from "react";
import { PartyPopper } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { mandarParabensNoFeedAction } from "@/app/(app)/academia/actions";

const parabensEmTexto = (n: number) => `${n} parabéns`;

/**
 * O "Parabéns" de um item do Feed (Ajustes Gerais 7C, FUN-972): o botão e a
 * contagem na própria linha. Um por pessoa e item — depois de mandar, vira
 * "Enviado" com a contagem e não volta. No próprio item (ou para quem não
 * pode mandar), só a contagem, quando há.
 */
export function BotaoDeParabensDoFeed({
  acontecimentoId,
  nome,
  total: inicial,
  dei,
  podeMandar,
}: {
  acontecimentoId: string;
  nome: string;
  total: number;
  dei: boolean;
  podeMandar: boolean;
}) {
  const [enviado, setEnviado] = useState(dei);
  const [total, setTotal] = useState(inicial);
  const [mandando, iniciar] = useTransition();
  const toast = useToast();

  const classe = "inline-flex min-h-8 flex-shrink-0 items-center gap-1 rounded-md px-2 text-micro font-semibold [@media(pointer:coarse)]:min-h-11";
  const contagem = total > 0 && <span className="tabular-nums">{total}</span>;

  if (!podeMandar || enviado) {
    if (total === 0) return null;
    return (
      <span className={`${classe} text-fg-muted`}>
        <PartyPopper size={13} aria-hidden />
        <span aria-hidden className={enviado ? "hidden sm:inline" : "hidden"}>
          Enviado ·
        </span>
        <span aria-hidden>{contagem}</span>
        <span className="sr-only">{enviado ? `Você deu parabéns. ${parabensEmTexto(total)}` : parabensEmTexto(total)}</span>
      </span>
    );
  }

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
    <button
      type="button"
      onClick={mandar}
      disabled={mandando}
      aria-label={`Dar parabéns para ${nome}${total > 0 ? ` (${parabensEmTexto(total)})` : ""}`}
      className={`${classe} border border-border text-brand hover:bg-brand-subtle disabled:opacity-[var(--c41-disabled-op)]`}
    >
      <PartyPopper size={13} aria-hidden /> <span className="hidden sm:inline">{mandando ? "Enviando…" : "Parabéns"}</span>
      {contagem}
    </button>
  );
}
