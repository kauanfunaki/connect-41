"use client";

import { useEffect } from "react";

/**
 * A tarefa aberta no modal por um link antigo (com o uuid) troca o endereço
 * para o número curto (02/12/2026, melhoria-943): a página inteira já fazia
 * isso pelo `abrirPeloEndereco`, mas o modal interceptado não, e o uuid ficava
 * na barra para quem copiasse o link. Troca só o último trecho, sem navegar:
 * o cartão já está aberto.
 */
export function EnderecoCurtoDaTarefa({ daRota, curto }: { daRota: string; curto: string }) {
  useEffect(() => {
    if (daRota === curto) return;
    const { pathname, search, hash } = window.location;
    const fim = `/itens/${encodeURIComponent(daRota)}`;
    if (!pathname.endsWith(fim)) return;
    const novo = `${pathname.slice(0, -fim.length)}/itens/${encodeURIComponent(curto)}${search}${hash}`;
    window.history.replaceState(window.history.state, "", novo);
  }, [daRota, curto]);
  return null;
}
