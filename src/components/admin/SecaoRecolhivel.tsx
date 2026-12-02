"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";

function assinarHash(aviso: () => void) {
  window.addEventListener("hashchange", aviso);
  return () => window.removeEventListener("hashchange", aviso);
}

/**
 * Uma seção de Setores e módulos que começa recolhida (02/12/2026,
 * melhoria-944): o foco da tela são os Módulos, e o resto abre quando se
 * precisa. Quando o endereço aponta para algo de dentro (`#horario-da-agenda`,
 * o item do menu das Configurações), ela já abre e rola até lá — fechada, o
 * destino do link ficaria escondido.
 */
export function SecaoRecolhivel({
  titulo,
  resumo,
  ancora,
  children,
}: {
  titulo: string;
  /** O que há dentro, curto, na linha: "Com reuniões". */
  resumo?: React.ReactNode;
  /** O `id` de dentro que, no endereço (`#…`), abre a seção. */
  ancora?: string;
  children: React.ReactNode;
}) {
  const hash = useSyncExternalStore(assinarHash, () => window.location.hash, () => "");
  const pedida = !!ancora && hash === `#${ancora}`;
  const [escolha, setEscolha] = useState<boolean | null>(null);
  // O link chegou de novo: vale ele, e não o que a pessoa fez antes.
  const [pedidaAntes, setPedidaAntes] = useState(pedida);
  if (pedida !== pedidaAntes) {
    setPedidaAntes(pedida);
    if (pedida) setEscolha(null);
  }
  const aberto = escolha ?? pedida;

  useEffect(() => {
    if (!pedida || !ancora) return;
    // Depois da animação de abrir (200 ms): antes, o destino ainda não tem altura.
    const t = setTimeout(() => document.getElementById(ancora)?.scrollIntoView({ block: "start" }), 250);
    return () => clearTimeout(t);
  }, [pedida, ancora]);

  return (
    <section aria-label={titulo}>
      <BlocoRecolhivel
        titulo={<span className="text-card-title">{titulo}</span>}
        resumo={resumo}
        aberto={aberto}
        onAbertoChange={setEscolha}
        className="bg-surface shadow-xs"
        classeDoConteudo="space-y-4 px-4 pb-4"
      >
        {children}
      </BlocoRecolhivel>
    </section>
  );
}
